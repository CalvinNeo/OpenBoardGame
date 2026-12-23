# task258 · 菇菌奋战 / Mushroom Fight

## 1. 游戏身份

- 实体桌游：《菇菌奋战》（B 站教学视频 BV1c5Cyz9Ey4 使用的译名）。2–4 人的聚会类德州牌型游戏，一局四轮，单局约 20 分钟。
- 发行信息：视频称其为 2026 年 12 月上海 BGM 展亮相的新品。**官方英文名、设计师与发行商未能从公开渠道确认**，平台英文显示名暂用直译 "Mushroom Fight"，拿到官方信息后应替换。
- BGG：没有找到对应条目。权重 1.50 是按规则复杂度估的，不是 BGG 数据（见 §9）。
- 平台登记：`game_id = "mushroom_fight"`，name "Mushroom Fight"，name_zh "菇菌奋战"，`min_players = 2`，`max_players = 4`，`turn_mode = "turn"`，配置项只有可选的 `seed`（`hide_config_seed=True`，不回传浏览器）。
- 战略 AI 标记：`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS` 已含 `mushroom_fight`，Select Game 里名字后带 🤖。
- 规则来源只有一条：B 站视频 BV1c5Cyz9Ey4。官方说明书没有找到（见 §2）。

## 2. 规则来源与时间点

官方说明书、原版条目、BGG 页面都没有通过搜索拿到（BGG 被 Cloudflare 拦截，B 站 AI 总结与字幕接口需要登录）。规则是用内置浏览器打开视频，按下面的时间点逐帧读取烧录字幕、「游戏流程」图示和提示卡特写整理出来的。

| 时间点 | 读到的内容 |
| --- | --- |
| 6–40 s | 片头展示配件：数字牌、蘑菇标记、镂空蘑菇标记、星星标记、提示卡 |
| 30–142 s | 「游戏流程」六步图示，提示卡上的牌型表与两列分值 |
| 96–127 s | 放标记阶段字幕：轮流放、每次一个、普通标记翻牌、第四次可拿公共区 |
| 105.5–110 s | 镂空蘑菇标记的用法，以及用它在第四次拿中央公共牌时星星翻面 |
| 150–218 s | 每轮开局：每人 8 张，留 1 张个人牌、放 1 张公共牌、其余 6 张摆前排；颜色只决定牌背 |
| 198.5–202 s | 问答字幕：颜色不影响牌型大小 |
| 230–370 s | 实际对局中的标记放置过程，核对前排升序与翻牌方式 |
| 390–530 s | 收牌（个人牌加 4 张）与第一轮比牌、计分 |
| 476–496 s | 第一轮比牌画面：葫芦、两对、两对、一对 |
| 600–750 s | 第二轮比牌：同牌型比点数（三条 6 胜三条 3），星星用于完全相同时破平 |
| 820–940 s | 第三轮比牌：顺子第一得 3 分、三条第二得 2 分，星星翻面即失去破平 |
| 965–1105 s | 第四轮与终局计分 |

## 3. 置信度表

| 规则 | 依据 | 置信度 |
| --- | --- | --- |
| 牌组 32 张，四种颜色各 1 到 8 | 片头配件与 30–40 s 画面 | 高 |
| 颜色只决定牌背，不影响牌型大小 | 198.5–202 s 问答字幕 | 高 |
| 每轮每人 8 张：1 张个人牌、1 张公共牌、6 张前排 | 150–218 s 字幕与桌面布局 | 高 |
| 前排按点数从小到大暗摆，顺序公开 | 多帧核对翻牌后仍为升序 | 高 |
| 每人每轮 4 个标记（3 个普通、1 个镂空），按座位轮流放 | 96–127 s 字幕与放置过程 | 高 |
| 前三次只能放在别人前排，第四次才可以放公共区 | 96–127 s 字幕 | 高 |
| 普通标记拿走并翻开牌，镂空标记拿走但保持暗置 | 105.5–110 s 字幕 | 高 |
| 比牌用个人牌加自己拿到的 4 张，共 5 张 | 390–450 s 收牌画面 | 高 |
| 8 档牌型与两列分值，第一名拿前列、第二名拿后列 | 提示卡特写与多轮计分 | 高 |
| 两对与四连在同一档 | 提示卡同一行 | 高 |
| 同档牌型比构成牌型的点数 | 第二轮比牌（三条 6 胜三条 3） | 高 |
| 星星标记在完全相同时破平 | 第二轮比牌与提示卡 | 高 |
| 用镂空标记拿公共区的牌会把星星翻面，本轮失去破平 | 105.5–110 s 字幕与第三轮画面 | 高 |
| 四轮结束后总分最高者获胜 | 965–1105 s 终局计分 | 高 |
| 同档不比较牌型以外的零散牌 | 推断：提示卡没有踢脚牌说明，这样星星破平才有意义 | 低（推断） |
| 两对与四连同档时怎么比 | 推断：两对先比大的一对再比小的一对，四连比最大连号 | 低（推断） |
| 星星状态也相同时并列，共享该名次分数 | 推断 | 低（推断） |
| 镂空标记用在非公共牌上时星星保留 | 推断：字幕只提到拿中央牌会翻面 | 中（推断） |
| 2–3 人局的发牌 | 推断：从 32 张里随机发 8 张一人，多余的牌不用 | 低（推断） |
| 终局平分时并列获胜 | 推断 | 低（推断） |

## 4. 规则摘要

一轮的流程：

1. 发牌：每人 8 张。
2. 布阵：每人同时留 1 张个人牌、暗放 1 张进公共区，其余 6 张按点数从小到大暗摆成前排。
3. 放标记：从持有起始标记的玩家开始按座位轮流，每人放 4 次。普通蘑菇标记(🍄)拿走牌并翻开，镂空蘑菇标记拿走但保持暗置。前三次只能放在别人前排还没被拿走的牌上，第四次也可以放在公共区还没被拿走的牌上。
4. 比牌：每人的 5 张牌是个人牌加自己拿到的 4 张，全部翻开，按牌型表排名。
5. 计分：第一名拿牌型表的第一名分数，第二名拿第二名分数，其他人本轮 0 分。
6. 下一轮：起始标记顺移一位，重新发牌布阵。四轮后总分最高者获胜。

牌型表（`game/assets/mushroom_fight/cards.json`）：

| 牌型 | 样子 | 第一名 | 第二名 |
| --- | --- | --- | --- |
| 四张 | 1 1 1 1 | 5 | 4 |
| 葫芦 | 1 1 1 加 2 2 | 4 | 2 |
| 顺子 | 2 3 4 5 6 | 3 | 2 |
| 三条 | 1 1 1 | 3 | 2 |
| 两对 | 1 1 加 2 2 | 3 | 1 |
| 四连 | 4 5 6 7 | 3 | 1 |
| 一对 | 1 1 | 2 | 1 |
| 高牌 | 1 | 2 | 1 |

比较规则：先比档位，再比构成牌型的点数，零散牌不参与比较。完全相同时星星正面朝上的人排前面，星星状态也相同则并列同一名次并都拿该名次的分数。

## 5. 状态与实现

后端是一个文件 `game/mushroom_fight.py`，数据在 `game/assets/mushroom_fight/cards.json`，测试在 `tests/test_mushroom_fight.py`。

- 阶段：`setup → placing → round_over → final_review → game_over`。布阵阶段所有人同时提交，全员提交后进入轮流放标记。
- 动作：`setup`（个人牌与公共牌）、`place`（标记类型与目标位置）、`next_round`、`confirm_end`，都带 `turn`。只有 `place` 校验 `turn`，因为布阵和确认是同时行动，任何人的提交都应被接受。每次成功动作后 `turn` 加一，用来拒绝过期的放置请求。
- 卡牌按位置寻址（`front:<pid>:<i>`、`pool:<i>`、`personal:<pid>`），不按牌面寻址，隐藏牌可以下发到浏览器而不泄露数字。
- 比牌用 `evaluate_hand(numbers)`，返回 `(牌型, 主比较值, 次比较值)`。
- 轮末暂停：比牌后停在 `round_over`，所有人按 Next Round 才进入下一轮。第四轮结束后进入 `final_review`，所有人按 Confirm Result 后 `game_over=True`，Room Controls 才会出现 Play Again。
- `SERVER_HOOKS` 声明了 `hide_config_seed`、`bot_action_visibility`（setup 只暴露 type 与 turn）、`bot_delay_ms=600`、`active_game_guard="unfinished"`、`blocks_save_download`、`blocks_room_load`、`restore_for_reconnect`、`run_bots_on_reconnect`、`requires_confirmed_end_to_reopen`、`notify_confirmed_end`。`app.py` 没有游戏 id 分支。

## 6. 隐藏信息

- 牌背颜色公开，数字隐藏。隐藏牌下发时 `id` 与 `number` 都是 `null`。
- 摆牌者始终能看到自己摆出的所有牌。
- 普通标记翻开的牌所有人可见。
- 镂空标记拿走的牌在比牌前对所有人隐藏，包括拿牌的人。公共视图和机器人视图都走同一套 `_slot_visible` 规则。
- 比牌阶段（`round_over`、`final_review`、`game_over`）全桌亮牌。
- 别人的布阵选择、个人牌在比牌前不下发；`round_result` 与 `history` 只在亮牌阶段下发。

## 7. 前端约定

文件：`static/games/mushroom_fight.{html,css,js}`，按需加载注册在 `static/game_assets.js`，`static/index.html` 只保留空面板容器和页头 Hint / Help / Explain 按钮。JS 是 IIFE，只暴露 `renderMushroomFightGameState`、`showMushroomFightHeaderActions`、`clearMushroomFightState`。

- 布局：状态栏 → 提示条（轮到自己时含标记选择）→ 布阵手牌区 → 公共区 → 玩家块 → 本轮结算 → 终局计分 → 可折叠日志。玩家块在 760px 以上两列，手机单列。主体直接实现在 Game 面板内，没有额外的根容器框。
- 玩家标识：颜色加形状标记加全名，不用 P1、P2。
- 布阵：点一张设为个人牌，再点一张设为公共牌，确认栏里显示前排预览，Confirm 提交。点空白处、按 Esc 或点 Cancel 清空选择。
- 放标记：点亮的牌上盖一层原地确认（Take / Cancel），打开时底层牌行设为 `inert`，焦点落在 Take，点空白处或按 Esc 取消并把焦点还给那张牌。镂空标记拿公共区牌时确认层会提示失去星星破平。
- 轮末暂停与终局确认：Next Round、See Final Scores、Confirm Result 不做二次确认，确认后按钮禁用并保留结算面板。
- 图标说明：星星、分数、起始标记、标记余量等无交互图标支持桌面悬停和手机点击提示，3 秒自动消失。
- Help：6 个章节加基本规则，双语，无分号串联，牌型与标记用表格，emoji 写成「名称(emoji)」。末尾「规则来源」章节说明哪些是推断并指向本文档。
- Explain：除区域说明外，每张牌都有按位置生成的动态说明，写明这张牌当前是翻开还是暗置、数字或颜色、升序范围、被谁用哪种标记拿走、现在能不能放。
- Hint：在 Help 左边，用 💡 图标，双语，按当前局势给优先级和理由（布阵选牌、放标记目标排序、标记怎么选、等待时看什么、结算后怎么读）。开局前给出「尚未开局」的提示。

## 8. 机器人设计

机器人只看自己的公开视图，属于练习级启发式，不读取对手隐藏牌。

- 布阵（`_bot_setup`）：统计自己 8 张牌里每个点数的张数与邻近点数，个人牌取同点数最多、邻近最多的牌，公共牌给出点数低且没有同伴的牌。
- 放标记（`_bot_place`）：
  - 用已见数字算出每个点数还剩几张（每个点数只有 4 张）。
  - 对每张暗牌，用前排升序和左右已翻开的牌夹出可能范围，范围内的数字按剩余张数加权。
  - 对每个合法目标，用 36 次 Monte Carlo 采样补全自己的五张牌，按牌型表的两列分值估价（`0.6 × 第一名分 + 0.4 × 第二名分`，再加主次比较值的小权重）。
  - 镂空标记加减分：目标暗置 +0.30，目标已翻开 −0.25，目标在公共区再 −0.90（因为会失去星星破平）。
- 结算阶段机器人按 Next Round、Confirm Result，保证整局可以自动跑完。

## 9. 权重与标签

- `static/room.js` 的 `GAME_WEIGHT.mushroom_fight = 1.50`。没有 BGG 条目，这是估重：需要读前排升序和已翻牌来推断暗牌范围，加上四次放置的顺序与镂空标记时机，接近轻度聚会扑克。
- `game/tags.py` 的标签是 `("filler", "puzzle", "bluffing")`。

## 10. 接线清单

| 文件 | 改动 |
| --- | --- |
| `game/mushroom_fight.py` | 新增规则、视图、机器人、`SERVER_HOOKS` |
| `game/assets/mushroom_fight/cards.json` | 新增颜色、数字、牌型表与分值、回合参数 |
| `tests/test_mushroom_fight.py` | 新增规则、隐私、机器人、房间集成测试 |
| `tests/mushroom_fight.browser.cjs` | 新增浏览器验收脚本 |
| `static/games/mushroom_fight.{html,css,js}` | 新增界面、样式、交互 |
| `game/definitions.py` | 注册 `GameDefinition` |
| `game/__init__.py` | 导入并加入 `__all__` |
| `game/ai_metadata.py` | `STRATEGIC_AI_GAME_IDS` 加入 `mushroom_fight` |
| `game/tags.py` | 标签条目 |
| `game/dev_order.json`、`game/updated_at.json` | `python3 scripts/gen_dev_order.py` 重新生成 |
| `static/index.html` | `mushroomFightPanel` 空容器、`mushroomFightHeaderActions`、加载器版本号 |
| `static/game_assets.js` | `GAME_ASSETS.mushroom_fight` |
| `static/app.js` | `renderGameState` 分支 |
| `static/room.js` | `GAME_WEIGHT.mushroom_fight = 1.50` |

## 11. 推断与未确认项

以下细节视频没有演示到，当前按最保守的方式处理，拿到官方说明书后应逐条复核：

1. 同档牌型只比构成点数，不看零散牌。
2. 两对与四连同档时，两对先比大的一对再比小的一对，四连比最大连号。
3. 星星状态也相同时并列同一名次，两人都拿该名次的分数。只有前两名得分，第三名及以后为 0 分。
4. 镂空标记用在非公共牌上时星星保留，只有用在公共区牌上才翻面。
5. 2–3 人局从 32 张里随机发 8 张一人，多余的牌本轮不用。
6. 终局平分时并列获胜。
7. 起始标记每轮顺移一位，第一轮由座位最靠前的人持有。
8. 官方英文名、设计师、发行商未知，英文显示名是直译。
9. 权重 1.50 是估重，不是 BGG 数据。

## 12. 验证

验收日期 2026-12-21。

### 12.1 自动化检查

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 规则、隐私、机器人、房间集成 | `python3 -m unittest tests.test_mushroom_fight` | 24 项通过 |
| 接线与共享契约 | `python3 -m unittest tests.test_mushroom_fight tests.test_server_hooks tests.test_game_dev_order tests.test_ai_metadata tests.test_frontend_style_assets tests.test_help_contract tests.test_game_tags tests.test_game_names tests.test_game_updated_at` | 84 项通过，9 项跳过（其他游戏的 Explain 默认属性） |
| 完整套件 | `python3 -m unittest`（拆成 6 片并行） | 7384 项，15 项失败，都不在本游戏，见 12.4 |
| 浏览器验收 | `ROOM_TEST_URL=http://127.0.0.1:8796 PLAYWRIGHT_MODULE=<playwright-core> node tests/mushroom_fight.browser.cjs` | 输出 `MUSHROOM_FIGHT_UI_OK` |
| 语法 | `node --check static/games/mushroom_fight.js`、`node --check tests/mushroom_fight.browser.cjs` | 通过 |
| 元数据 | `python3 scripts/gen_dev_order.py` | 写出 198 个游戏顺序与更新时间戳 |
| 补丁格式 | `git diff --check` | 无报错 |

### 12.2 设备宽度与交互

- 宽度：1440、1024、390、320，用 Chrome headless，手机宽度开启触摸模拟。
- 夹具视图 13 个：setup、setup_wait、placing_me、placing_other、placing_fourth、round_over、round_over_wait、round_over_last、final_review、final_review_wait、game_over、spectator、two_players。每个宽度都自动扫溢出、重叠、状态栏遮挡、页头换行、Explain 入口。
- 真实房间整局（1 名玩家加 3 个机器人）：懒加载、页头顺序、布阵选牌、Esc 与点空白取消、标记选择、原地确认层（Take、Cancel、点蒙版取消、Esc 取消、取消后焦点回到原牌）、公共区第四次才开放、轮末暂停与 Next Round、刷新重连、四轮打完、终局计分表与 Confirm Result、game_over。
- Help：7 个 tab，中英双语，无分号；切换语言后面板跟着变英文，320px 下不溢出。
- Hint：开局前提示，局面建议带优先级和理由，中英双语。
- Explain：每张牌按当前内容动态解释，禁用控件也能解释，Explain 模式不会触发拿牌。
- 目视复核的截图：placing_me（1440、390、320）、setup（390）、placing_fourth（320）、round_over（390、320、1024）、final_review（320、1440）、confirm-390、help-320、hint-320、viewport-320、viewport-en-320。

### 12.3 合规、例外与未检查项

- 遵守 `DEV_GUIDE.md` 的前端、交互与开发要求。`app.py` 没有按 game_id 分支，差异都声明在 `SERVER_HOOKS` 上。
- 保留项：牌面用 Emoji 与 CSS 绘制，没有引入商用素材；英文显示名是直译；权重 1.50 是估重，不是 BGG 数据。
- 未检查：没有在真机上跑，只用了 Chrome headless 的触摸模拟。真实房间整局只有 1 名真人，多真人视角的隐藏信息由 Python 测试覆盖，没有开多个浏览器窗口对拍。spectator、two_players、game_over 等夹具只做了四个宽度的自动扫描，没有逐张目视。机器人强度没有做基准对局。§11 的推断项没有官方说明书可核对。
- 资源版本：`mushroom_fight.js?v=5`、`mushroom_fight.css?v=4`、`mushroom_fight.html?v=1`，首页加载器 `game_assets.js` 的 `?v=` 已升（当前 722，并行会话可能继续升高）。

### 12.4 完整套件里的失败项

完整套件共 7384 项，15 项失败，没有一项属于本游戏：

- `tests.test_halli_galli` 4 项，翻牌等待与按铃判定的断言。
- `tests.test_ark_nova_integration` 5 项。其中两处断言 `static/room.js` 里有 `currentGameType === "ark_nova"`，这个字符串在 HEAD 的 `room.js` 里已经不存在。
- `tests.test_ark_nova_maps` 1 项，地图 `map5a` 的生成数据与源数据不一致。
- `tests.test_bomb_busters_missions` 4 项，任务 45 的选项组合数是 259，测试期望 262。
- `tests.test_room_session.RoomSessionTests.test_reopen_moves_players_to_new_room` 1 项。用例用 `gold_rush` 开房后直接重开，但 `gold_rush` 声明了 `requires_confirmed_end_to_reopen`，用例造的状态里没有 `game_over`，重开被拒绝。本游戏同样声明了这个开关，符合「所有人确认终局后才能重开」。

这些失败都不涉及本游戏改动的文件，本次没有顺手修改。
