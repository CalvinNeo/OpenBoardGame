# Task 231: 脑洞量表（Top Ten）

## 目标与范围

在 OpenBoardGame 中实现 Aurélien Picolet 的合作派对桌游《Top Ten》（中文常称「脑洞量表」，2020，Cocktail Games）：后端规则模块、主题卡数据、前端界面（Help / Explain / Hint）、轮末暂停、终局确认与 Play Again、完整接线、单元测试与浏览器验收。

范围之外：计分排行、跨局统计、专门的 AI 策略。

## 规则来源

- Aurélien Picolet，《Top Ten》规则说明书（2020，Cocktail Games）。
- BGG 条目：<https://boardgamegeek.com/boardgame/300905/top-ten>。2026-12-15 用 `scripts/bgg_weight_scrape.py` 实测 averageweight = 1.0787，按仓库约定取 1.08 写入 `static/room.js` 的 `GAME_WEIGHT`，链接登记在 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS`。

## 规则实现

每局 4–9 人，全队共用一排独角兽代币，数量为 min(人数, 8)。默认 5 轮，可选 3 / 5 / 7 轮。撑到最后一轮结束还剩至少 1 只独角兽则全队获胜。

一轮的流程：

1. **队长选题**：队长从本局未用的主题卡中翻一张，从卡上两道题里选一道。
2. **抽数字**：参与本题的每位玩家抽一张 1–10 的数字牌，同轮不重复。队长通常也抽牌作答，但队长的牌不参与排序。
3. **写答案**：所有人同时作答，全部交完后答案一起公开。
4. **队长排序**：队长把其他人的答案按数字从小到大排成一列并锁定。排序过程中每次点选都会通过 `preview_order` 广播给全队。
5. **开牌**：按队长的顺序逐张翻牌，每张只与前一张已翻开的牌比较。后一张更小就翻一只独角兽（🦄 → 💩）。翻牌途中代币归零则立即停止翻牌、判负，剩余牌不再翻开。

特殊规则：

- 题目写给队长（用「我」称呼队长，题库里以 `captain_sits_out` 标记）时，以及 9 人局里，队长不抽数字也不作答。
- 轮末 `round_summary` 和终局 `final_review` 都要求全体玩家确认（`ready` 列表）后才继续；机器人通过 `bot_move` 自动确认。
- 终局面板列出每轮的题目、队长、排错张数和剩余独角兽，全体确认后才出现 Play Again。

## 与实体规则的差异和取舍

- 线上每张主题卡只有 2 道题（实体为双面 4 道），题库共 80 张卡、160 道题，数据在 `game/assets/top_ten/topics.json`。
- 答案限 120 字，禁止只写数字，避免直接泄露数字。
- 代币用 🦄 / 💩 emoji 表示，未使用商用素材。
- 机器人只做占位：随机选题、从题库取现成答案、随机排序。它不读取任何隐藏信息，也不加入 `STRATEGIC_AI_GAME_IDS`，Select Game 不标 🤖。
- `seed` 只用于复现牌序（测试和调试），Room Control 的配置卡不暴露。

## 配置

| 配置 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `rounds` | 3 / 5 / 7 | 5 | 进行几轮 |
| `language` | zh / en | zh | 题面与机器人答案的语言 |
| `seed` | 整数 | 无 | 固定洗牌结果 |

配置控件放在 Room Control 的配置卡（`#topTenConfigBox`），开局后自动隐藏。

## 后端接口

- `game/top_ten.py`：`TopTenGame`（`init_game` / `get_legal_actions` / `apply_action` / `get_public_view` / `bot_move` / `serialize` / `deserialize`）、`ACTION_SCHEMA`、`CONFIG_SCHEMA`。
- 阶段：`topic_pick → answering → ordering → round_summary → final_review → game_over`。
- 动作：`pick_topic`、`submit_answer`、`preview_order`（只广播草稿，不推进 `step`）、`submit_order`、`next_round`、`confirm_end`。
- 公开视图按 viewer 过滤：作答阶段只给本人数字；答案在 `ordering` 起才公开；数字在开牌后才公开。

## 前端

- `static/games/top_ten.html`：配置卡、头部按钮（💡 Hint 在 Help 左边，再右边是 Explain）、主面板三个 template。
- `static/games/top_ten.js`：渲染、交互、Help / Explain / Hint。Help 分「一轮怎么走 / 数字和答案 / 开牌和独角兽 / 排得准的诀窍」四个 tab，Explain 文案随当前局势动态生成，Hint 给出「现在可以做什么 + 当前局势 + 优先级和理由」。
- `static/games/top_ten.css`：`tt-` 前缀，移动端单列，桌面端答案卡多列。
- 玩家用颜色 + 形状标记加全名显示，不用 P1 / P2 指代。
- 选题用卡内蒙版做原地确认（Pick / Cancel）；点空白处取消选择，没有 Clear Selection 按钮。

## 接线清单

| 文件 | 改动 |
| --- | --- |
| `game/top_ten.py` | 规则模块（新建） |
| `game/assets/top_ten/topics.json` | 主题卡与机器人答案（新建） |
| `game/definitions.py` | 注册 `top_ten` |
| `game/__init__.py` | 导出 `TopTenGame` |
| `game/tags.py` | 标签 filler / cooperative / creative |
| `game/dev_order.json`、`game/updated_at.json` | 运行 `python3 scripts/gen_dev_order.py` 重新生成 |
| `app.py` | `notify_confirmed_end` 白名单加入 `top_ten` |
| `static/app.js` | `renderGameState` 分发到 `window.renderTopTenGameState` |
| `static/games/shared.js` | 开局时带上 `window.getTopTenConfig()` |
| `static/room.js` | `GAME_WEIGHT.top_ten = 1.08` |
| `static/game_assets.js` | 懒加载条目（脚本、样式、片段、面板、标题、头部钩子） |
| `static/index.html` | 配置卡、头部按钮、主面板三个空挂载点，并升级清单版本号 |
| `scripts/bgg_weight_scrape.py` | `GAME_URLS` 加入 BGG 链接 |

## 测试与验收

- `tests/test_top_ten.py`：单元测试（注册与种子确定性、非法配置与人数、题库完整性、隐私、开牌计数、轮末全员确认、5 轮终局、提前输光、9 人规则、序列化、公开视图可 JSON 化、机器人覆盖各阶段）。
- `tests/top_ten.browser.cjs`：CDP 驱动 headless Chrome 跑完整一局，覆盖 320 / 390 / 1024 / 1440 四档宽度的溢出、重叠、头部单行检查，以及选题蒙版、作答校验、排序草稿广播、开牌、轮末暂停、终局确认、Play Again、队长不参与分支、Help / Explain / Hint / Escape / 浮动提示。运行方式：`ROOM_TEST_URL=http://127.0.0.1:8841 node tests/top_ten.browser.cjs`，截图写入 `tmp/top_ten/`。
- 契约测试：`tests.test_help_contract`、`tests.test_hint_contract`、`tests.test_frontend_style_assets`。

## 未验证与例外

- 只在 headless Chrome（macOS）上验收，未在真实 iOS / Android 设备上触摸测试。
- 未做多真人同时在线的联机验收（浏览器测试是 1 名真人加 3 个机器人）。
- 实体规则里队长在非「我」题也要作答，线上照此实现；这部分仅由单元测试和浏览器测试覆盖，没有和实体桌游逐题对照。

## 2026-12-17 线下开黑：空白答案可提交

### 需求与范围

- 线下开黑时玩家可以口头说出答案，然后直接点提交。
- 不新增模式或配置，只放开空白提交。留空的答案在答案卡、队长参考卡、排序条和开牌结果里显示占位「🗣️ said aloud」。

### 改动

| 文件 | 改动 |
| --- | --- |
| `game/top_ten.py` | `submit_answer` 接受缺失或空白字符串，清洗成 `""` 后记录；非空答案仍禁止纯数字并限制 120 字，非字符串仍拒绝 |
| `static/games/top_ten.js` | 提交表单不再拦截空输入；答案卡、排序条、队长参考卡、开牌结果对空白答案显示占位；队长参考卡改为按 `is_answerer` 判断（队长留空作答时仍显示）；Help、Explain 和作答区说明补充线下提示 |
| `static/games/top_ten.css` | 占位文本样式（`.is-spoken`） |
| `static/game_assets.js`、`static/index.html` | 升级相关资源与清单版本号 |
| `tests/test_top_ten.py` | 去掉「空白答案必拒」断言，新增空白提交用例与前端契约检查 |

### 检查

- `python3 -m unittest tests.test_nine_upper_game tests.test_top_ten`：37 项通过。
- `node --check static/games/top_ten.js`、`node scripts/smoke_load.cjs top_ten`：通过。
- 浏览器验收（headless Chrome + 本地服务，1 名真人 + 3 个机器人）：队长和非队长两种身份的空白作答都被接受，锁定提示、答案卡、队长参考卡、开牌结果都显示占位；320 / 390 / 1024 / 1440 四档宽度无横向溢出、无元素越界、无重叠；无页面报错。排序条上的占位与答案卡共用同一个渲染函数，本次没有覆盖到（机器人队长不会发排序草稿）。
- `git diff --check`：通过。

### 备注

- 题库 30 张卡里有 11 张两道题都让队长回避，3 轮局约 4% 的概率整局都没有队长作答的题。这是既有数据特征，与本改动无关。（扩充后的数字见 2026-12-20 一节。）

## 2026-12-20 题库扩充：新增 100 道题

### 需求与范围

- 在原 30 张卡、60 道题的基础上再补 100 道题，参考官方主题卡的写法：每题给一个情境，再给一条从 1 到 10 的尺度（`low` → `high`）。
- 新题全部原创，只沿用官方题目的题材和句式，没有逐字照抄实体卡。
- 不改规则、接口和前端；只改数据、题库完整性测试、浏览器验收的选种逻辑和本文档。

### 改动

| 文件 | 改动 |
| --- | --- |
| `game/assets/top_ten/topics.json` | 新增 `c31`–`c80` 共 50 张卡、100 道题（中英双语题干与量表标签） |
| `tests/test_top_ten.py` | 题库完整性测试收紧：不少于 80 张卡 / 160 道题，同语言题干不重复，题干与量表标签有长度上限，`low` 与 `high` 不相同 |
| `tests/top_ten.browser.cjs` | 队长不参与分支不再依赖固定种子 2，改为从种子 1 起逐个尝试，直到首张主题卡带队长回避题 |
| `designs/task231.md` | 更新题库规模与统计 |

### 题库统计

- 80 张卡、160 道题；队长回避题 51 道（约 32%）。
- 两道题都让队长回避的卡有 19 张。整局（3 / 5 / 7 轮）都没有队长可作答的题的概率约为 1.2% / 0.05% / 0%。
- 题干最长：中文 26 字、英文 71 字符；量表标签最长：中文 7 字、英文 21 字符。

### 检查

- `python3 -m unittest tests.test_top_ten`：21 项通过。
- 浏览器验收（headless Chrome，1 名真人 + 3 个机器人）：179 项通过，0 失败。
- `git diff --check`：通过。
