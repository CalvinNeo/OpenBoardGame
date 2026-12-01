# Task 207: 行动代号 · Codenames

## 范围与规则依据

- 实现经典双队 4–8 人文字版与黑白图形版，不包括双人合作、三人规则或 Duet。
- 官方产品与规则入口：https://www.czechgames.com/en/codenames/
- BGG：https://boardgamegeek.com/boardgame/178900/codenames
- 2026-11-27 使用 `scripts/bgg_weight_scrape.py` 的 `_fetch_weight` 获取 averageweight=1.2516，Select Game 显示 1.25。
- 词库是本项目原创的 101 组中英词语及语义标签，不复刻商业词卡或使用商业 UI 资源，无模型依赖。
- 图形版采用 Pictures 的 20 张、5×4 身份板规则，卡面为本项目原创的 40 张黑白组合插图，借鉴多义联想与超现实组合的玩法，不复制原版卡面。

## 设置与状态流程

`setup → clue → guess → turn_end → clue … → result → game_over`

- Room Control Start 后先进入独立设置界面，尚不生成词卡和身份板。配置入口不出现在游戏主板。
- 座位顺序交替分到红队和蓝队，前两位分别是情报员，其余为队员。支持奇数人数，两队人数允许不同。
- 玩家只能修改自己的队伍和身份，每队恰好一位情报员且至少一位队员。被占用的情报员席位不可抢占。
- 房主在独立设置页选择 Words / Pictures 及中文或英文。文字版语言决定词库，图形版语言只决定练习机器人的线索语言。检查有效分队后开始任务，开始后不能换身份、版本或语言。
- 使用系统随机源抽取不同卡面并随机先手。文字版抽取 25 个词，独立打乱 9 位先手特工、8 位后手特工、7 位路人、1 位刺客。图形版抽取 20 张图，对应 8 位先手特工、7 位后手特工、4 位路人、1 位刺客。
- 只有当回合队伍的情报员能出线索，只有该队队员能提交猜词。多人队伍中任一队员均可代表全队提交。

## 线索与猜测

- 一个连续词语加一个数字。线索经过 NFKC、去除首尾空白，限制为最多 32 个文字字符，无空格、数字、标点和控制字符。
- 文字版未揭晓词语与线索双向子串匹配，英文大小写不敏感。已揭晓的词不再限制线索。图形版可用图中物体名称作为线索，不对图片序号做词语匹配，禁止用序号或坐标暗示。
- 服务器只检查字面合法性。词义、词形变化、谐音、翻译、专有名词等争议由玩家裁定，Help 明确禁止靠位置、拼写、颜色或表情暗示。
- 数字 1–9 最多猜数字加一次，0 与 unlimited 没有次数上限。至少猜一次后才能主动 End turn。
- 猜中己方特工可以继续，猜中对方特工计入对方进度并结束回合，路人结束回合，刺客立即判负。
- 任意一队最后一位特工被揭晓时该队获胜，即使是被对方猜出。刺客判负优先。
- 回合结束暂停保留棋盘、线索和记录，所有玩家各点一次 Next Round 后才换队。
- 终局公开身份，展示胜方、原因、两队已找到/总计/剩余特工，以及队员名单。所有玩家 Confirm result 后才设 game_over 并开放 RC Play Again。

## 隐私、并发与存档

- `get_public_view` 对队员和旁观者隐藏所有未揭晓身份，仅情报员可见完整身份板。终局才公开全部身份。
- 设置阶段没有身份板，换身份不会提前看到未来分配。
- 每次操作必须匹配 game_token 和 revision，过期、重复、异队、越权、额外字段、布尔冒充整数均拒绝，拒绝时不修改状态。
- 公共 action 事件只含操作类型与操作者，不输出身份板。记录只含公开线索和已揭晓词卡。
- 完整状态保存在服务器，活动存档下载和复制载入均禁止，包括仅磁盘存在的冷存档。凭原座位 reconnect_token 可恢复身份与私密视角。
- 存档校验版本、玩家、分队、语言、20 / 25 张卡面唯一性、身份分布、阶段、猜测次数、线索、记录形状、结果与确认。图形版另外校验图片 ID 白名单、无答案序号及历史图片引用。不含 edition 的旧存档按 words 读取。
- 再开局更换 token，清空旧词卡 DOM、线索、选择与结算。离房和切换游戏同样清理私密内容。

## 简单 AI 设计

- 情报员机器人只使用自己的合法公开视角，对词库的语义标签评分。每个己方关联词加一分，其他词减五分，刺客减二十分，选最高分合法标签及对应数量。
- 图形版改为匹配原创图片的中英语义标签，标签不下发到公开视图，也不是玩家必须使用的标准答案。图形版队员同样不能读取隐藏身份。
- 队员机器人只能从自己的公开视角匹配词库标签，完全不读取隐藏身份。找不到关联且已经猜过时停止，必须猜测时随机选择未揭晓词。
- AI 是不依赖外部模型的练习策略，不理解任意真人线索，也不保证避开刺客。Help 中明确说明限制。
- Bot 自动确认回合和终局。最终确认是 Bot 时同样同步 RC 状态。
- `STRATEGIC_AI_GAME_IDS` 登记此专用语义策略，游戏选择器显示 🤖。

## 前端实现

- 主棋盘直接放在 Game 内，文字版 5×5、图形版 5×4 网格保持位置，米色情报档案视觉，自绘色块和形状标记区分红/蓝/路人/刺客。图形版卡面保持黑白，身份显示于外框与页脚。
- 手机展开主棋盘随页面滚动，无棋盘内部滚动、无页面横向滚动。英文长词可换行。
- 点词卡只选中，在紧邻棋盘下方确认或取消。空白和 Escape 可取消，触摸滑动不选卡。
- 状态、人数与只读身份提供桌面悬停和移动点按三秒提示，交互词卡点击不额外弹提示。
- 使用共享中英 Help（基础三句、组队、线索、结算章节）与 Explain，支持禁用控件、阻止真实行动和 Escape。
- 团队名单与历史位于棋盘后，历史折叠且限制高度滚动。RC 隐藏时用红边提醒己方行动。
- HTML、CSS、JS 全部注册为懒加载资源，首页只有空面板与空 header 容器，版本号随清单更新。
- 全部非游戏 UI 使用英文，无 JSON 输入、额外 ACTION 面板、Clear Selection 或商业素材。

## 原创黑白图片资源

- `game/assets/codenames/pictures.json` 保存 40 张逐张独立绘制的构图、边界、题材分类及练习机器人标签。`scripts/gen_codenames_pictures.py` 只负责统一留白、居中及输出独立 SVG，不再通过共享主体图标拼装卡面，资源位于 `game/assets/codenames/pictures/`。
- 使用白色底与黑色描边，不含文字、外链、脚本或预设物体名。构图统一缩放并居中，四周保留边距，避免放大后裁切。重建命令为 `python3 scripts/gen_codenames_pictures.py`，不需要外部模型、API key 或额外运行时依赖。
- 每局从资源池无放回抽取 20 张。公开卡片仅包含 Image NN、图片 ID / URL、当前允许看到的身份与是否揭晓，服务器不公开图片语义标签。
- 所有人均可点击图片打开大图，Previous / Next 仅本地浏览，不发送行动。仅当前队员有 Confirm guess。Back to board 保留选择，Escape 或点遮罩取消选择，点弹窗内部留白不关闭。
- 缩略图失败后点击 Retry image 会重载并放大。大图有独立错误提示与 Retry image。状态 revision 改变、断线、切房与重玩都会关闭大图并清除选择和图片 URL，避免旧选择提交或残留私密身份。

## 验收记录

- 实现文件：`game/codenames.py`、`game/assets/codenames/words.json`、`static/games/codenames.html`、`static/games/codenames.css`、`static/games/codenames.js`。
- 接入文件：`app.py`、`game/definitions.py`、`game/__init__.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`、`static/app.js`、`static/room.js`、`static/game_assets.js`、`static/index.html`、`scripts/bgg_weight_scrape.py`。
- 测试：`tests/test_codenames.py`、`tests/codenames.browser.cjs`。
- Chrome 320、390、1024、1440px 检查设置、出线索、猜词、情报员、旁观者、回合暂停、确认后等待、下一回合、终局、再开局、中英文及长名字/长日志，无页面横向滚动、文字溢出或相邻区域重叠。截图在忽略目录 `tmp/codenames-ui/`。
- 四个独立浏览器身份联机验证建房、加入、Ready、Start、设置、身份保密、出线索、选词确认、刺客终局、刷新重连、存档封锁、全员确认后下载与再开局。
- Chrome 触摸模拟 320、390px 验证滑动不选卡、轻点选卡、空白取消、只读身份提示及三秒消失。四种宽度均检查中英 Help 全部页签，检查弹窗边界、内容横向溢出与 Escape。Explain 检查禁用 End turn 的解释且不提交行动。
- `python3 -m unittest tests.test_codenames tests.test_room_session tests.test_frontend_style_assets tests.test_help_contract tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata tests.test_game_picker_contract`：108 项通过，其中行动代号 21 项，包含机器人作为最后一人确认时通知 RC。
- `node --check` 检查游戏、浏览器回归及改动公共脚本通过，`node scripts/smoke_load.cjs codenames` 初始化通过，`git diff --check` 通过。
- `PLAYWRIGHT_MODULE=/tmp/codenames-qa/node_modules/playwright node tests/codenames.browser.cjs` 通过，含 4 种宽度、移动触摸、懒加载、隐私、四人联机、重连、存档封锁与重玩。
- 运行 `python3 scripts/bgg_weight_scrape.py --timeout 5 --out tmp/codenames-bgg-weights.json`，行动代号返回 1.2516。已运行开发顺序和更新时间生成器，保留同工作区其他游戏的并发改动。
- 未通过的既有检查：`tests.test_game_tags` 的全游戏覆盖断言缺少 `marrakech` 标签，该缺失也存在于本任务前的 HEAD，未修改无关游戏。
- `tests/game_assets.browser.cjs:50` 仍因首页共享脚本白名单只允许 `shared.js`，而当前首页还加载 `shared_help.js` 和 `shared_effects.js` 而提前失败。行动代号自己的真实浏览器回归已经单独验证首次不加载、进入后懒加载。
- 尝试全量 `python3 -m unittest`，运行超过七分钟，出现失败标记且仍在掼蛋 AI 搜索测试中，为避免继续占用计算资源主动中断。没有取得完整全量报告，不把它描述为通过。运行日志位于忽略目录 `tmp/codenames-full-unittest.log`。
- 本次功能和受影响 UI 已按 DEV_GUIDE 的布局、交互及隐私要求实现并通过专项验收，但由于上述全局检查缺口，不宣称 DEV_GUIDE 全项验收完全通过。实体 iOS/Android、Windows 字体与 Safari 未实测。英文长词在 320px 上按字母换行以保持 5×5 位置，无裁切。

## 2026-11-27 图形版增量验收

- 修改文件：`game/codenames.py`、`app.py`、`static/games/codenames.html`、`static/games/codenames.js`、`static/games/codenames.css`、`static/game_assets.js`、`static/index.html`、`tests/test_codenames.py`、`tests/codenames.browser.cjs`、本文件。新增 `game/assets/codenames/pictures.json`、`game/assets/codenames/pictures/p001.svg` 至 `p040.svg`、`scripts/gen_codenames_pictures.py`。未改公共 CSS、游戏注册或根 README，保留其他本地文件。
- Chrome 320 / 390 / 1024 / 1440px 检查两种版本的设置、线索、队员 / 情报员 / 旁观视角、回合结束和终局，图形版主板、大图弹窗及中英 Help 无横向溢出或相邻内容重叠。40 张 SVG 均验证可访问、黑白、留白、无脚本 / 文字 / 外链和生成器字节一致性。
- 大图检查上一张 / 下一张、仅本地浏览、确认猜测、Back 保留选择、Escape / 遮罩取消、内部留白不关闭、旁观者与情报员无猜测权限、Explain 不触发猜测、缩略图 / 大图加载失败重试、版本更新及断线清理。Chrome 320 / 390px 触摸模拟检查滑动不选图、不打开大图和轻点浏览。
- 两种版本分别通过四个独立浏览器身份的真实四人建房、Ready、Start、线索、猜测、终局、重连、存档封锁、全员确认与再开局。图形版额外检查猜测阶段刷新后不保留旧大图且不泄露身份。截图与素材总览在忽略目录 `tmp/codenames-ui/`。
- `python3 -m unittest tests.test_codenames tests.test_room_session tests.test_frontend_style_assets tests.test_help_contract tests.test_game_updated_at tests.test_game_picker_contract`：108 项通过，其中行动代号 27 项，包含两种语言图形机器人完整对局、不读隐藏身份、旧文字存档兼容及非法图片存档拒绝。
- `PLAYWRIGHT_MODULE=/tmp/codenames-qa/node_modules/playwright node tests/codenames.browser.cjs` 通过。`node --check static/games/codenames.js`、`node --check tests/codenames.browser.cjs`、`node scripts/smoke_load.cjs codenames` 和 `git diff --check` 通过。
- 验收范围符合 DEV_GUIDE 的本次布局、配置位置、Help / Explain、触控、防误触、身份隐私与回合确认要求，但不宣称全项完全验收：未实测实体手机、Safari 和 Windows 字体，未重跑全量 Python 套件。既有通用资源浏览器脚本白名单失败和游戏标签缺项仍如上记录。桌面 RC 注入原生大图弹窗后，其停靠栏存在 2px 的既有内部边界溢出；无页面横向滚动，本次不修改共享停靠栏，游戏专项几何检查排除此共享浮层。

## 2026-11-27 图形题材重绘与去重

- 用户指出首版重复鲸鱼、雨伞、时钟等主体，导致卡面缺乏题材差异。此次完整替换 40 张构图，而非仅调换相同图标的组合位置。
- 参考 CGE 官方 Pictures 产品页 https://www.czechgames.com/games/codenames-pictures 的文字介绍及实物卡面照片，借鉴其多元素联想、剪影辨识和题材跨度，自行构思并绘制，不下载或复用官方图片。卡面继续采用项目原生 SVG，不需要图片生成服务或模型配置。
- 题材分为自然、交通、食物、工具、艺术、建筑、科学、运动、日常和奇幻，共 10 类，每类 4 张。每张有独立主体和两个不同的可见元素，例如刺猬 / 针插、火山 / 爆米花、鳄鱼 / 拉链、自行车 / 剪刀、奶酪 / 迷宫、桥 / 皮带、原子 / 杂耍、毛巾 / 幽灵。
- 40 个主体标识、80 个具体元素标识及 40 份绘图均不重复，不含共享 `<use>` 图标。分类和元素只用于资源审查，不下发玩家视图，也不作为标准答案显示。
- 允许保留可用于出线索的跨题材关联，不刻意把每张隔离成无关联单图。每张 4 个中英 AI 标签，每种语言至少 100 个不同标签，单标签最多覆盖 4 张，任意两张最多共享 1 个标签。该检查仅防止再次大面积撞题，实际联想仍由玩家决定。
- 本轮修改文件：`game/assets/codenames/pictures.json`、`game/assets/codenames/pictures/p001.svg` 至 `p040.svg`、`scripts/gen_codenames_pictures.py`、`tests/test_codenames.py`、`tests/codenames.browser.cjs`、本文件。另更新 `game/codenames.py` 与 `static/games/codenames.js` 的图片缓存版本，以及 `static/game_assets.js`、`static/index.html` 的入口版本，确保浏览器不沿用旧图。未改布局、规则、公共样式、游戏注册或其他并发开发内容。
- `python3 -m unittest tests.test_codenames tests.test_frontend_style_assets tests.test_help_contract`：41 项通过，其中行动代号 28 项，包含新增主题分布 / 元素去重 / 标签重合上限检查，以及生成器一致性、隐私、存档和中英机器人完整对局。JS 语法检查、`node scripts/smoke_load.cjs codenames` 与 `git diff --check` 通过。
- `PLAYWRIGHT_MODULE=/tmp/codenames-qa/node_modules/playwright node tests/codenames.browser.cjs` 通过，覆盖 320 / 390 / 1024 / 1440px、全部 40 张 SVG 的访问与边界、主板与放大浏览 / 确认 / 取消 / 重试、Help / Explain、移动触摸防误触和两种版本的四人联机 / 重连 / 存档封锁 / 重玩。目视复核完整 40 张总览、320px 棋盘、390px 大图和 1440px 情报员棋盘，主轮廓区分明显，卡面无裁切。
- 当前素材总览：`tmp/codenames-ui/pictures-contact-sheet.png`，完整界面截图同目录，均为忽略的本地验收产物。本轮遵循 DEV_GUIDE 的相关要求，但未实测实体手机、Safari、Windows 字体，既有共享 RC 边界和全局检查例外不变，因此不宣称全项验收通过。
