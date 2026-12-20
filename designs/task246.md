# Task 246: 断章取义（Duanzhang Quyi）

## 目标与范围

在 OpenBoardGame 中实现聚会作画猜词桌游《断章取义》（game_id `duanzhang_quyi`，2–6 人，同时行动）。本任务包含：

- 后端规则引擎 `game/duanzhang_quyi.py`（单文件）与词库 `game/assets/duanzhang_quyi/words.json`（100 张词卡、400 个二字词，由 `scripts/gen_duanzhang_quyi_words.py` 生成）。
- 前端 `static/games/duanzhang_quyi.{html,css,js}`：词卡原地蒙版确认、双画板作画与 2 人局 slot tabs、猜词与 Pass、提示、轮末结算、终局详尽计分与全员确认、Download Memories（入口只在 Room Control 房间列表，不进游戏面板）、Help / Explain / Hint、非交互图标 tooltip。
- 开局配置只放在 Room Control 的 `duanzhangQuyiConfigBox`，游戏面板内不放配置。
- 简单 bot（可打完整局），不计入 `STRATEGIC_AI_GAME_IDS`，Select Game 不显示 🤖。
- 单元测试 `tests/test_duanzhang_quyi.py`（32 项）与浏览器验收 `tests/duanzhang_quyi.browser.cjs`（320 / 390 / 1024 / 1440 四个宽度，加一次真实开房 + 2 个 bot 的 live 局与重连恢复）。

英文名使用 Duanzhang Quyi：BGG 的 boardgame/2196 Out of Context 是 1985 年的无关游戏，本作没有 BGG 条目，`static/room.js` 的 `GAME_WEIGHT.duanzhang_quyi` 为 `null`。

## 规则来源与推断项

规则依据官方摩点项目（152988）玩法简介与 B 站介绍视频 BV1aSUkBfEuv 整理。官方说明书正文没有取到（摩点详情页是图片，B 站视频无字幕），下列内容属于推断实现，拿到说明书后需要复核：

- 2 人模式：一位出题人独自画两个字，另一位猜词。
- 作画限时：可选的软计时，前端倒计时归零自动交卷，后端不强制。
- 提示时机：第 1 次全员猜错打开「顺序」提示，第 2 次全员猜错打开「角标颜色」提示。
- 一轮中只要有人猜中，本轮立刻结束并公开答案；无人猜中才进入下一次猜词。
- 猜错的词公开淘汰，之后不能再选。
- 轮数：人数 × draw_cycles；2 人局为 4 × draw_cycles。

## 规则实现摘要

### 配件与发牌

- 每轮发 9 张词卡，每张 4 个词，共 36 个候选词（`CANDIDATE_COUNT = 36`）。
- 每个词占一个角标颜色槽位（蓝 / 黄 / 粉 / 橙），提示二会用到。
- 词库 100 张卡、400 个词；发牌时避开已经用过的词（`used_words`）。

### 词库规则

`scripts/gen_duanzhang_quyi_words.py` 确定性生成 `game/assets/duanzhang_quyi/words.json`（种子 246），规则如下：

- 100 张卡 × 4 个二字词 = 400 个不重复的词，全部是常见的具体事物（能画出来），不收抽象词、虚词和酒类词。
- 候选池按 28 个细分主题组织（食物、哺乳动物、水果、蔬菜、交通工具、工具、鸟类、水生动物、昆虫、家居、服饰、天空、风景、建筑、配饰、文具、家具、餐具、身体、球类、运动动作、植物、玩具、家电、乐器、节庆、矿物、城市），每个主题有配额（合计 400），主题内按「熟悉、好画」排序取词。
- 同一张卡的 4 个词来自 4 个不同主题，且 4 个词之间不共用任何汉字（叠词如「星星」只在词内重复）。
- 用字上限：主题内同一个词根字最多出现 2 次（后缀字「子 / 头」最多 4 次）；全库同一个词根字最多 7 次（后缀字最多 40 次）。
- 全库不出现：重复词、反序词对（计算 / 算计）、带声调完全同音的词对，以及 `BANNED_PAIRS`（95 对）里的近义词与形近词，例如 外套 / 大衣、信箱 / 邮筒、喷泉 / 泉水、雪糕 / 冰棍、面具 / 口罩、台灯 / 吊灯、闹钟 / 挂钟、滑雪 / 滑冰、金牌 / 银牌、书包 / 背包、唢呐 / 喇叭、梯子 / 楼梯、刷子 / 牙刷、扇子 / 风扇、榴莲 / 石榴、樱桃 / 樱花、熊猫 / 小猫、轮船 / 油轮、月饼 / 饼干、毛衣 / 大衣、石头 / 岩石、包子 / 馒头。互斥对全库生效（不只是同一张卡），因为每轮随机上桌 9 张卡。
- 同音检查用 `pypinyin`（带声调），未安装时生成器与测试自动降级。

原因：两位出题人各画一个字，猜词者要从 36 个词里选。如果两个候选词的两幅画可以互相解释（近义、反序、形近，或共用一个字且东西本身相近），这两幅画就无法指向唯一答案。上一版词库里存在「算计 / 计算」这类组合，所以整库重做，并换掉了鹌鹑、泥鳅、玛瑙、唢呐、战鼓、茅屋、粮仓等偏冷僻或难画的词。

当前统计：400 词、535 个不同汉字、非后缀共字词对 356 对、单字最多出现 38 次（「子」）。

`tests/test_duanzhang_quyi.py` 的 `WordBankTests` 覆盖：100 卡 / 400 词 / 全为二字词、卡内词与词之间不共字、无反序对与常见互斥对、无同音对、`words.json` 与生成器一致（重新 build 后比对并调用 `validate()`）。
### 轮数与出题人配对

- 3 人以上：按座位连成环，相邻两人组成一轮的两位出题人（`build_schedule`）。`draw_cycles = 1` 时每人作画 2 次，轮数等于人数；`draw_cycles = 2` 时每人作画 4 次，轮数等于人数 × 2。每个 cycle 轮换出场顺序并翻转配对方向。
- 2 人局：每轮一位出题人画两个字，两人轮流，共 4 × draw_cycles 轮。

### 回合流程

阶段依次为 `select` → `draw` → `guess` → `round_over` → `final`（最后一轮结束后直接进入 `final`）。

1. 选词：两位出题人商定一个词。任一方发 `propose_word`（词索引 + 自己画第 1 个还是第 2 个字），另一方发 `accept_word` 锁定，也可以改提别的词。2 人局由出题人直接锁定。猜词者只看到 36 个候选词。
2. 作画：每位出题人画自己选的那个字，发 `submit_drawing`（slot + 640×400 PNG data URL）。2 人局出题人有两块画布。两幅画都交齐后进入猜词；交卷后画板关闭，只保留已交画作；作画阶段看不到对方的画。
3. 猜词：所有猜词者同时作答（`submit_guess` 或 `pass_guess`），全部到齐后结算。
   - 有人猜中：本轮立刻结束，公开答案与分工。
   - 无人猜中且未满 3 次：进入下一次猜词并解锁一条提示；第 2 次给「顺序」（左图是第 1 个字），第 3 次给「角标颜色」（目标词所在槽位的颜色）。
   - 猜错的词加入 `eliminated`，公开划掉。
   - 3 次都无人猜中：本轮结束，两位出题人各扣 1 分。
   - 猜词阶段两幅画匿名展示且左右顺序随机打乱，直到顺序提示打开或答案公开。
4. 轮末：暂停并展示答案、两幅画与每位玩家的得分变化；全员 `next_round` 后才进入下一轮。
5. 终局：`final` 面板列出总分、每轮得分明细与每轮回顾；全员 `confirm_end` 后 `game_over`，出现 Play Again。

### 计分

- 第 1 次猜中 +2 分（`POINTS_FIRST_ROUND`），第 2、3 次猜中各 +1 分（`POINTS_LATER_ROUND`）。
- 出题人不因作画得分；本轮无人猜中时每位出题人 −1 分（`DRAWER_PENALTY`）。
- 终局最高分获胜，并列者都标为胜者。

### 动作表

| 动作 | 载荷 | 阶段 | 说明 |
| --- | --- | --- | --- |
| propose_word | word, char | select | 出题人提议词并选择画第几个字 |
| accept_word | - | select | 搭档接受提议，锁定目标词 |
| submit_drawing | slot, image_data | draw | 提交某个字的画作 |
| submit_guess | word | guess | 猜词者锁定答案 |
| pass_guess | - | guess | 放弃本次猜词 |
| next_round | - | round_over | 确认看完本轮结算 |
| confirm_end | - | final | 确认看完终局复盘 |

### 配置项（Room Control）

- `draw_cycles`：1（标准，每人作画两次）或 2（加长，每人作画四次）。
- `draw_seconds`：0（不限）、60、90、120 秒。
- `CONFIG_SCHEMA` 与 `merge_config` 对非法值回退默认值；`static/games/shared.js` 的 `emitRoomStart` 在开局请求里带上配置。

## 隐私与视图

`get_public_view` 按查看者裁剪：

- 选词阶段只有出题人能看到 `proposal`，猜词者只拿到 36 个候选词。
- 作画阶段 `boards` 为空，出题人只能看到自己已交的 `your_boards`，看不到对方的画。
- 猜词阶段两幅画匿名（Drawing A / B）且顺序打乱；轮末与终局才公开 `char`、`drawer_name` 与分工。
- 目标词在猜词阶段不进入公开视图；`eliminated`、提示与猜词记录对所有人公开。
- 观战者没有任何可用控件。

## 前端实现

- 面板结构：状态条 → 玩家条 → 横幅 → 主区（左：画作 / 提示 / 画板 / 轮末结算；右：词格 / 动作 / 猜词记录）→ 终局面板。左栏没有内容时主区收成单栏（`.dzq-main.is-single`），词格铺满整行。
- 词卡蒙版：点词后原地弹出确认；出题人的两个按钮是词的两个字（选画哪个字），猜词者是 Guess，搭档提议是 Accept / Counter。点空白处或按 Esc 取消。窄屏（≤ 520px）按钮纵向排列并隐藏副标题，保证内容不溢出卡片。
- 画板：canvas 640×400，8 色、3 档笔刷、橡皮、画布内清空确认、Submit Drawing；计时归零自动交卷。
- Help：基本规则 + 5 个标签页，中英双语；Explain：34 个解释键，覆盖面板中所有带 `data-duanzhang-quyi-explain` 的元素；Hint：💡 位于 Help 左侧，按当前阶段给出带理由的优先级列表；非交互图标桌面悬停、手机点击显示 3 秒 tooltip。
- Download Memories：游戏面板（含头部）内不出现任何下载按钮。下载入口只保留在共享的 Room Control 房间列表里——本房间那一行的 📜（`static/room.js` 的 `room-memories-btn`），大厅阶段禁用（title 提示游戏开始后可用），对局中可点。Help 文案指向 Room Control。后端 `download_memories` / `build_memories_html` 生成离线 HTML，文件名 `{game_id}-YYYYMMDD-HHMMSS-{room_id}.html`。

## 接线清单

- 新增：`game/duanzhang_quyi.py`、`game/assets/duanzhang_quyi/words.json`、`scripts/gen_duanzhang_quyi_words.py`、`static/games/duanzhang_quyi.{html,css,js}`、`tests/test_duanzhang_quyi.py`、`tests/duanzhang_quyi.browser.cjs`、`designs/task246.md`。
- 修改：`game/definitions.py`（注册）、`game/__init__.py`、`game/tags.py`、`app.py`（bot 动作脱敏、confirm 元组）、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/games/shared.js`、`static/room.js`、`game/dev_order.json`、`game/updated_at.json`。

## Bot

`bot_move` 是随机 / 概率型：选词阶段收到搭档提议就接受，否则随机提议；作画阶段提交程序生成的线条图；猜词阶段按 0.18 + 0.12 ×（已猜次数 − 1）的概率直接猜中，否则从未淘汰的词里随机选，10% 概率 Pass。它不计入 `STRATEGIC_AI_GAME_IDS`。`app.py` 把 bot 动作脱敏为只回 `{"type": ...}`，不向客户端广播词或画作。

## 测试与验收

- 单元测试：`python3 -m unittest tests.test_duanzhang_quyi`，32 项通过（含 4 项词库规则测试）。
- 合约与元数据：`tests.test_help_contract`、`tests.test_hint_contract`、`tests.test_frontend_style_assets`、`tests.test_game_dev_order`、`tests.test_ai_metadata`、`tests.test_game_updated_at` 全部通过。
- 前端检查：`node --check static/games/duanzhang_quyi.js`、`node scripts/smoke_load.cjs duanzhang_quyi`（LOAD_OK）。
- 浏览器验收：`ROOM_TEST_URL=http://127.0.0.1:8791 CHROME_DEBUG_PORT=9347 node tests/duanzhang_quyi.browser.cjs` 通过。检查内容：
  - 320 / 390 / 1024 / 1440 四个宽度下 20 个阶段的视图：页面与面板无横向溢出、无裁切、无重叠、画布比例正确、Help 与 Reconnect 同行、Hint 在 Help 左侧。
  - 交互：蒙版打开与 Esc / 空白取消、Accept / Counter、作画 / 清空 / 交卷、2 人局 slot tabs、计时 chip、猜词 / Pass、提示、轮末 Next Round、终局确认与 Play Again 门槛、Download Memories（只在 Room Control 房间列表；游戏面板内为 0 个，且 `/api/room/memories` 仍可生成离线文件）、Hint / Help / Explain、tooltip。
  - 回归断言：8 个画笔色块计算后的背景色两两不同（防止被工具栏通用样式覆盖成同色）。
  - 大厅：配置只在 Room Control，开局后隐藏。
  - live：真实开房 + 2 个 bot 打一轮，画作上桌，刷新后座位与牌桌恢复。
- 截图：`tmp/duanzhang-quyi-ui/` 共 131 张，已逐宽度目检关键画面。

## 验收中发现并修复的缺陷

1. 点击词卡后蒙版闪开即关：`renderGrid()` 在自身 click 处理器里重绘，被点的节点在事件冒泡到 document 时已脱离 DOM，清选区逻辑误判为点击了外部。改为用 `event.composedPath()` 判断。
2. 320px 提议蒙版溢出：卡片只有 70px 高，按钮文字换行后超出蒙版。把说明文字移到横幅，按钮改为单行，窄屏纵向堆叠并隐藏副标题，同时把词按钮最小高度恢复为 34px。
3. 1024 / 1440 选词阶段左栏留白：`.dzq-main.is-single` 规则存在但从未被切换。新增 `syncMainLayout()`，左栏无内容时收成单栏并隐藏左栏。
4. 清空画布确认无效：确认按钮先调用了会在确认框打开时返回 false 的 `canDrawSlot()`，画布没有被清空。改为先关确认框再判定并清空。
5. 1440px 终局历史里最后一轮的画被拉到约 670px 宽：把历史画作条限制为 480px 以内的缩略图。
6. Hint 条目的粗体标题与理由连成一行：理由改为标题下单独一行。
7. 8 个画笔色块全部显示成同一种颜色：`.dzq-tool-group button` 的特异度高于 `.dzq-color`，把色块的 `background` 覆盖成了卡片底色，选中态又盖了一层墨色。通用规则改为 `.dzq-tool-group button:not(.dzq-color)`，色块保留各自的 `--pen` 颜色，选中态改为描边加轻微放大。
8. Download Memories 原来放在轮末与终局面板里，占了游戏主体的位置；第一次只把它挪到面板头部（`#duanzhangQuyiMemoriesBtn`），但头部仍属于游戏主界面。
9. 词库里存在「算计 / 计算」这类近义、反序、形近词同卡或同库的情况，两幅单字画作无法区分；另有鹌鹑、泥鳅、玛瑙、唢呐等偏冷僻的词。按「词库规则」整库重做：互斥对扩到 95 对并全库生效，换掉冷僻词，补入小狗、公鸡、龙虾、琵琶、相机、书店、药店等更熟悉的词。
10. Download Memories 仍未离开主界面：面板头部的 📜 被指出还在游戏主界面里。已把游戏面板（含头部）里的下载按钮、Explain 键和点击接线全部删除，入口只保留在共享的 Room Control 房间列表（本房间那一行的 📜）。浏览器验收改为断言游戏面板内 0 个下载控件，并检查 Room Control 房间列表的 📜 在大厅禁用、对局中可用，且 `/api/room/memories` 仍能生成离线文件。

## 已知限制

- 规则含推断项，见「规则来源与推断项」。
- 没有策略 AI，Select Game 不标 🤖。
- 作画限时是软计时，刷新页面后按 `phase_started_at` 重新计算剩余时间。
- 浏览器验收用本机无头 Chrome（CDP 驱动），环境没有 Playwright，未跑 `tests/game_assets.browser.cjs`。
- `tests.test_game_tags.test_every_registered_game_has_known_tags` 仍因仓库原有的 `marrakech`、`azul_sintra` 缺标签而失败，与本游戏无关。
