# Task 220: 洪水警报（Turn the Tide）

## 目标与范围

在 OpenBoardGame 中实现 Stefan Dorra 的《Turn the Tide / Land Unter》（2023 年新天鹅堡中文版《洪水警报》）。3–5 人、同时出牌、每轮 12 个小回合、轮数等于玩家人数。范围包含后端规则、机器人、前端牌桌、Help / Explain、房间配置卡与测试。6 人变体（10 张天气牌、水位 1–10）不在范围内，盒装规则为 3–5 人。

## 规则来源与卡牌数据

- 规则以 Gamewright 英文规则书（Turn_the_Tide_Rules.pdf）与中文规则整理（186996.com《洪水警报》规则）为准，两者一致。
- 卡牌数据在 §game/assets/turn_the_tide/cards.json§：60 张天气牌、24 张水位牌（1–12 各两张）、24 个救生圈、每手 12 张。
- 天气牌上的救生圈图案按实物牌面逐张核对（开箱文的 5 张天气牌照片，每张 12 张牌）：1–12 与 49–60 无图案，13–24 与 37–48 为半圈，25–36 为整圈，合计 24 个救生圈。数字颜色沿用 NSV 版：1–12 黄、13–24 绿、25–36 蓝、37–48 紫、49–60 红。
- 规则书的示例手牌插图与文字有出入（其中一张画了 13 张牌，另一张按实物图案只有 2.5 个救生圈而文字写 3.5），实现以实物牌面为准。

## 规则实现

### 开局

60 张天气牌洗匀后每人发 12 张，剩下的牌本局不用。每手牌的初始救生圈数 = 12 张牌图案之和（两个半圈算一个），剩余半个舍去。水位牌洗匀成牌堆。

### 小回合

1. 翻开两张水位牌，记为较小与较大。
2. 所有在场玩家同时暗出一张天气牌。
3. 全部人放好后同时亮牌。数字最大的人拿较小的水位牌，第二大的人拿较大的水位牌，其他人不拿牌。新水位牌盖在旧牌上面，只有最上面那张算当前水位。
4. 比较所有在场玩家当前水位，数值最高的人翻掉一个救生圈，并列最高的人都要翻。
5. 打出的天气牌进入弃牌堆。

天气牌数字在整局内唯一，所以不会出现并列。

### 淘汰与轮末

翻掉最后一个救生圈的人仍留在场上，再次需要翻而已经没有救生圈时才被淘汰。淘汰者本轮不再出牌，也不再参与水位比较。一轮在所有人打完 12 张牌时结束，场上只剩两名玩家时立即结束。

### 计分

每轮结束：每个还正面朝上的救生圈 1 分；没有救生圈但未被淘汰 0 分；被淘汰 -1 分。面前水位最低的人额外 +1 分，并列最低各 +1 分，没有水位牌视为最低。最后一轮结束后总分最高者获胜，并列者共同获胜。

### 轮换

一轮结束并由所有玩家确认后，每位玩家把这一手 12 张天气牌连同救生圈传给左手边的玩家，救生圈全部翻回正面，水位牌重新洗匀，开始下一轮。轮数等于玩家人数，所以每个人都会用到每一手牌。

### 解释性决定

1. 被淘汰的玩家不参与「最低水位」奖励。中文规则写明淘汰者「不再参与本轮后续出牌和潮汐比较」，其水位牌已翻面。
2. 同一小回合翻出的两张水位牌数值相同时，两名玩家各拿一张同值牌。
3. 天气牌在本轮已经打过的历史默认不下发（与实体版一致，打出的牌面朝下放一旁），房间选项打开后才显示。

## 后端

§game/turn_the_tide.py§ 一个文件实现全部规则。

- 状态是纯嵌套 Dict：§players§（手牌、已出牌、水位牌堆、救生圈、是否淘汰、当前选择、得分）、§decks§ 与 §hand_of§（每手牌及其当前持有者，用于轮换）、§tide_deck§ / §tide_cards§、§submitted§、§ready§、§last_hand§、§round_history§、§round_result§ / §round_results§、§winners§。
- 动作：§play§（带 §card§）、§next_round§、§confirm_end§，都带 §step§ 防过期。非法动作返回错误且不改动状态。
- 视图按观看者裁剪：只有自己的手牌与本回合选择可见，其他人只给手牌数、救生圈、当前水位、是否已放牌与总分；水位牌堆顺序与未发的牌不下发。
- 序列化用 §copy.deepcopy§。带 §seed§ 的配置完全可复现（洗牌与机器人都由种子派生）。

## 机器人

机器人是内嵌的评估策略（§_choose_card§），因此在 Select Game 里标记 🤖。

- 只使用人类能看到的信息：自己的手牌、本轮已经亮过的牌、公开的水位与救生圈、每人的剩余手牌数。测试 §test_bot_does_not_peek_at_hidden_choices§ 保证它不读取别人暗放的牌。
- 对手里每张候选牌做 24 次采样：从未知牌中随机发给其他在场玩家，按「当前水位是否为全场最高」决定他们偏向出大牌还是小牌，然后按规则分配水位牌，统计自己翻掉救生圈的期望次数。
- 最后一个回合额外计入「最低水位 +1」的期望，评分相同时优先保留大牌（取结果最好的两张随机其一，避免完全可预测）。

## 前端

§static/games/turn_the_tide.{html,css,js}§，全局函数全部带 §turnTheTide§ 前缀。

- 布局：顶部一行回合 / 小回合与状态；左侧水位牌与玩家行，右侧自己的手牌。玩家行依次是名字（颜色圆点 + 全名 + You / Bot 标记）、救生圈、当前水位、上一小回合打出的天气牌、本小回合放下的牌、总分。上一小回合的结果直接并入玩家行，翻掉救生圈的人旁边显示红色 -1。
- 出牌用原地确认：点一张牌后在该牌上方盖一层半透明蒙版（宽度不足时向两侧扩展并限制在手牌区内），上面是 Play 与 Cancel。点击空白处或按 Escape 取消选择。
- 轮末与终局：结算面板列出每位玩家每轮的得分与原因（剩余救生圈、+1 最低水位、out），所有玩家确认后才继续；终局需要全员确认后才在 Room Control 出现 Play Again。
- Help 使用共享组件，中英双语，四个章节（流程、水位与救生圈、计分、技巧）。Explain 覆盖牌桌、水位牌、玩家行、手牌、每张天气牌、结算与按钮。
- 图标：救生圈与水位牌用 CSS 绘制（整圈 / 半圈 / 已翻面），不使用 emoji，避免旧版 Windows 缺字。
- 提示：非交互元素（救生圈、水位、上一张牌、总分、玩家名）鼠标悬停或手机点击显示说明，3 秒后自动消失。
- 手机端：尺寸随视口宽高缩放，高屏（高度 ≥ 820px）手牌改为 4 列 3 行以用满一屏；结算阶段在矮屏上只保留结算面板，高度 ≥ 700px 时在结算面板下方保留玩家列表。

## 房间配置

Room 区域新增配置卡 §turnTheTideConfigBox§：复选框「Show every card played this round」，默认关闭。开局后隐藏。§seed§ 仍是隐藏配置，不下发给客户端。

## Hint

头部在问号（Help）左边新增 §turnTheTideHintBtn§。点击后弹出与 Help 同风格的对话框，中英切换、Close、Escape 与点击遮罩关闭。

- 现在可以做什么：按阶段与玩家状态给出当前可执行的动作（出牌、等待、确认结算、已淘汰、观战）。
- 当前局势：自己的救生圈、水位、总分，是否为全场最高，其他处于危险或没有救生圈的玩家，最后一个回合的提示，以及结算阶段的本轮得分与原因。
- 优先级：按重要性排序并给出理由。自己是全场最高时先脱身（抢较低的水位牌）；否则先避免成为第二高而拿走较高的水位牌；救生圈只剩 0–1 个时保住救生圈；可以把水位压低时给出可选建议；最后一个回合提示争取最低水位 +1。
- 建议出的牌：对每张手牌做 40 次采样，估算抢到低水位、拿到高水位、不拿牌和翻掉救生圈的概率，给出建议牌、备选与最危险的牌。
- 估算只使用界面上看得到的信息（自己的手牌、上一小回合亮过的牌、每个人的水位与剩余手牌数），不读取别人暗放的牌，也不读取默认隐藏的本轮历史。

## 接线

§game/turn_the_tide.py§ → §game/definitions.py§（§turn_mode="simultaneous"§）→ §game/__init__.py§ → §game/tags.py§（filler、auction）→ §game/ai_metadata.py§ → §scripts/gen_dev_order.py§ → §static/games/turn_the_tide.*§ → §static/game_assets.js§ → §static/index.html§（面板、头部按钮、配置卡、加载器版本）→ §static/app.js§（渲染分发）→ §static/room.js§（GAME_WEIGHT 1.52、配置卡刷新）→ §static/games/shared.js§（开局配置、配置卡刷新）→ §app.py§（seed 过滤、机器人动作脱敏、终局确认通知、Play Again 守卫）→ §scripts/bgg_weight_scrape.py§（BGG 1403）→ §tests/test_turn_the_tide.py§。

## 测试与验收

- §tests/test_turn_the_tide.py§：20 项，覆盖注册与可复现开局、卡牌数据、发牌、小回合分配、最高水位与并列、最后一次机会与淘汰、轮末条件、计分、手牌轮换、终局确认、动作校验、存档往返、同时出牌的保密性、机器人不偷看、3–5 人机器人整局。
- §tests/test_help_contract§、§tests/test_frontend_style_assets§、§tests/test_frontend_script_names§、§tests/test_room_session§、§tests/test_ai_metadata§、§tests/test_game_dev_order§、§tests/test_game_updated_at§、§tests/test_game_names§、§tests/test_game_picker_contract§ 通过。
- 全量 §python3 -m unittest§：5733 项，15 个失败，全部是仓库既有问题（Ark Nova、Bomb Busters 第 45 关、Halli Galli、Marrakech 标签缺失），本游戏没有失败。
- UI 验收（无头 Chrome，DevTools 协议驱动真实开局）：320×568、390×667、390×844、1024×768、1440×900 均无横向溢出、整页不滚动；检查了选牌蒙版、Play、悬停提示、Escape 取消、Help 打开与 Escape 关闭、Explain 模式点击水位牌、Hint 按钮位于问号左边、Hint 对话框的中英文内容与 Escape 关闭、轮末与终局阶段的 Hint、轮末结算、终局确认，以及 5 人与 3 人两种人数。
- 未检查：实体 iOS / Android / Windows、横屏手机、§tests/game_assets.browser.cjs§（本机没有 Playwright，改用无头 Chrome）。

## Hint 迁移到共享对话框（2026-12-09）

- 删除脚本自建的 `<dialog>`、中 / 英语言按钮、`hintLang()` 与只重绘 Hint 的 `obg:help-lang` 监听，改用 `shared_help.js` 的 `obgCreateHint`（`hintWidget`）。`render(lang)` 把 `lang` 直接传给 `hintContent(language)`，不再读全局语言；标题、中 / 英、Close、Escape、遮罩关闭、焦点归还与 `aria-expanded` 由共享组件负责。
- 行为保持：Hint 按钮仍带 `data-ttt-explain="hint"`（Explain 模式下点击仍是解释）；收到新状态时调用 `hintWidget.refresh()`；离开房间或隐藏页头时 `hintWidget.close()`。提示内容、40 次采样估算与 `.ttt-hint-note` 样式未改，模板与 CSS 没有改动。
- 修改文件：`static/games/turn_the_tide.js`。`static/game_assets.js` 中 `turn_the_tide` 的 `scripts` 需要升级 `?v=`。
- 验收：`node --check static/games/turn_the_tide.js` 通过；`node tmp/hint_check_local.cjs turn_the_tide 2` 42/42（320 / 390 / 1024 / 1440）。官方 `tmp/hint_check.cjs` 对本游戏不可用：它用 `document.querySelector('[id$="HintBtn"]')` 取文档里第一个 Hint 按钮，而 `static/index.html` 内联的 `entropyCatsHintBtn` 在 DOM 顺序上早于 `turnTheTideHintBtn`，脚本因此等待一个隐藏按钮超时；`tmp/hint_check_local.cjs` 是临时副本，只把按钮选择改成"第一个可见的 Hint 按钮"，其余检查完全相同。
- 未验证：后端 `tests/test_turn_the_tide.py` 未运行（纯前端改动）；实体设备与其他浏览器未实测。

## Hint 文案精简（2026-12-09）

- 按 `tmp/hint_concise_brief.md` 只改文案：每条建议＝一句"现在做什么"＋一句"为什么"；删掉规则复述和"估算 / 40 次采样"这类内部说法。当前局势最多三行，只留会影响决定的事实：自己的救生圈与水位是否全场最高、一位对手的同等风险、最后一手的额外 1 分。
- 建议牌改成"打出 X。它最可能……。翻掉救生圈的风险约 N%。"，备选与最危险的牌只留牌面和风险；说明行改成"风险只按你现在看得到的牌来算。"。建议顺序、40 次采样、牌面与风险数值、HTML / CSS 结构都没有改。
- 修改文件：`static/games/turn_the_tide.js`（`hintContent`）。`static/game_assets.js` 中 `turn_the_tide` 的 `scripts` 需要升级 `?v=`。
- 验收：`node --check` 通过；`node tmp/hint_check.cjs turn_the_tide 2` 46/46。本游戏没有断言 Hint 文案的前端测试。

## Help 流程配图（2026-12-15）

- 需求：Help 讲操作流程时配上界面图，指出界面上对应的位置，不增加导览环节。
- 素材：§static/assets/turn_the_tide/§ 下的 §help_desktop.png§、§help_mobile.png§、§help_confirm_desktop.png§、§help_confirm_mobile.png§、§help_review_desktop.png§、§help_review_mobile.png§，由真实对局截图加编号标注生成，生成脚本在 §tmp/turn_the_tide/§（不纳入版本控制）。
- 「流程」章节开头放编号图和 1 到 7 的说明：回合计数、Hint / Help / Explain、本回合的两张水位牌、玩家行、自己的手牌、出牌确认蒙版、结算面板。流程正文以及「水位与救生圈」「计分」「技巧」在提到这些位置时引用编号。
- 宽度 700px 以上显示电脑端截图，以下显示手机端截图。图片按原始尺寸显示，超过对话框宽度才缩小。
- 修改文件：§static/games/turn_the_tide.js§（Help 文案）、§static/games/turn_the_tide.css§（§.ttt-help-figure§ 等）、§static/game_assets.js§ 与 §static/index.html§（版本号）。
- 验收：无头 Chrome 打开 Help 的「流程」页，6 张图全部加载成功，390 与 1024 下分别显示手机端与电脑端三张；320×568、390×844 仍然一屏放下、无横向溢出；§tests.test_help_contract§、§tests.test_frontend_style_assets§、§tests.test_frontend_script_names§ 通过。
- 未验证：实体设备。界面改动后需要重新生成截图并升级图片的 §?v=§。
