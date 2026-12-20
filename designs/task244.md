# Task 244: 吸爆松饼（Muffin Time）

## 目标与范围

在 OpenBoardGame 中实现卡牌游戏《吸爆松饼》（Muffin Time，Big Potato Games / TomSka，asdfmovie 主题，2–8 人）。

- 后端规则引擎 `game/muffin_time.py`（单文件）与卡牌数据 `game/assets/muffin_time/cards.json`。
- 策略 AI（Select Game 中带 🤖 标记），能打完整局。
- 前端 `static/games/muffin_time.{html,css,js}`：Help（中英双语、8 个 tab）、Explain（点选具体元素，含逐张卡牌）、Hint（💡，位于 Help 左侧，按局势给优先级与理由）。
- 完整接线、单元测试 `tests/test_muffin_time.py`（33 项）、真实 Chrome 的 4 档宽度 UI 验收。
- `game_id` = `muffin_time`，2–8 人，`turn_mode` = `turn`，BGG 权重 1.03（boardgame/286735）。

不实现的范围：官方 200+ 张卡中依赖线下身体/社交动作且无法在线结算的部分未收录；收录的 91 张唯一卡以效果可在线结算为准。线下口头约定的陷阱与小游戏改用荣誉制（见下）。没有开局配置项，`CONFIG_SCHEMA` 只接受可选 `seed`（测试与复现用），不在 Room Control 中暴露。

## 规则实现摘要

- 每人开局 3 张牌，目标张数默认 10。轮到自己时可以先盖 1 张陷阱牌（面前最多 3 张，满了要选一张替换），然后二选一：从抽牌堆抽 1 张，或打出 1 张行动牌。MUFFIN FACTORY 之类允许本回合再打行动牌。
- 牌库抽完时把弃牌堆洗回牌库。手牌里没有行动牌且抽不到牌时，回合自动跳过；所有人都动不了时按最大手牌收尾。
- 获胜：手牌恰好等于目标张数时主动喊 `It's Muffin Time!`，并保持到自己下个回合开始。张数一变口号作废，需重新喊。
- 改规则的牌：TIME OF DEATH 把目标改成 1–20 之间的任意数；HOLD YOUR HORSES 暂时禁止所有人获胜；THE END / ONE YEAR TO LIVE 在出牌者下个回合开始时让牌最少或最多的人获胜；DRAW A BEAR 抽到 DESMOND 立即获胜；I'M CRAZY 重开牌局并重新发牌。
- 回合上限 60 轮，到上限按最大手牌结束（`round_limit`）。
- 每轮结束进入 `round_review`，全员点 Next Round 才继续；起手胜利判定先于回合回顾。
- 终局进入 `final_review`，全员点 Confirm End 之后才进入 `game_over`；此时 `room:reopen` 才放行（服务端守卫 + 客户端在局内隐藏 Reopen 按钮）。

### 响应窗口与反击

- 可以被反击的牌打出后先开响应窗口：出牌者默认同意，其余玩家依次选择 Pass、出 1 张反击牌或翻 1 张符合条件的陷阱牌。有人回应后窗口重新打开，叠起来的牌从上往下结算。
- 小游戏牌与 YOU'RE DEAD 不能被反击。
- 反击效果包括取消（退回手牌 / 移出游戏 / 拿走 / 惩罚 / 抽牌 / 让出回合 / 跳过）、改目标、一起承担、双倍、反偷等。响应栈中的独立效果按累积修正结算，避免保护名单误过滤受益人。
- 玩家可以在反应窗口里勾选 Auto-pass：没有任何可出的反击牌或可翻的陷阱时自动发送 Pass。开关只影响本人界面，存在 localStorage，默认开启。

### 陷阱、小游戏与荣誉制

- 陷阱牌盖在自己面前，只有本人看得见。被偷或被逼弃牌时触发的陷阱（YOU FOOL、UPSIDE DOWN、NEEDLES 等）、常驻陷阱（CARD SICK、SUPER GUY）与手动陷阱各有触发条件；翻开后进入弃牌堆。
- 小游戏（猜拳、猜行动牌张数、线下挑战、抛硬币）不可反击：猜拳由双方各出一个手势，抛硬币由服务端随机，线下挑战由被指定的人如实自报成功或失败。
- 线下口头约定的陷阱在线上没有对应触发动作，改由拥有者在自己的回合翻开并亲自指定目标，属于荣誉制。

### 隐私

- 手牌只发给本人；盖着的陷阱只显示张数；牌库顺序与牌库顶隐藏；偷牌与抽牌日志只记张数，不记牌面。
- 机器人只使用自己的手牌和桌面公开信息。

## 数据与来源

- 卡牌数据：91 张唯一卡（55 行动 / 16 陷阱 / 20 反击，其中 7 张小游戏）。英文牌名与效果取自 NamuWiki 的 Muffin Time 卡表（asdfmovie.fandom.com 被 Cloudflare 拦截，未采用）。
- **中文牌名与牌面文本为自制译文**：未找到官方中文版卡表，文档与界面上均按自制译文呈现，不标注「未核对/占位」。
- BGG：`scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 加入 `https://boardgamegeek.com/boardgame/286735/muffin-time`，抓取 `averageweight = 1.0256`，`static/room.js` 的 `GAME_WEIGHT` 写入 1.03。

## AI

- 专用策略 AI 注册在 `game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS`：按与目标张数的差距决定抽牌 / 弃牌 / 偷牌，接近目标时保留反击牌，并在响应窗口与选择阶段按局势作答。
- 冒烟：2/3/4/6/8 人各 50 个种子共 250 局，0 错误，全部结束，牌数守恒（脚本在忽略目录 `tmp/`，未入库）。

## 前端

- `static/games/muffin_time.html`：header 模板（💡 Hint、Help、Explain）、面板模板（状态栏、玩家条、牌桌、反应窗口、决策区、手牌区、tooltip）、`muffinTimeDialog`。
- `static/games/muffin_time.js`：渲染、选牌展开（原地确认）、选项构建（target / targets / mode / number / replace）、响应窗口与自动 Pass、选择面板、回合回顾、终局面板、日志文本、Help / Explain / Hint、Esc、触摸滚动抑制、Socket 监听同步。对外只有两个带游戏前缀的全局：`renderMuffinTimeGameState`、`showMuffinTimeHeaderActions`。
- `static/games/muffin_time.css`：独立样式，通过 `GAME_ASSETS.styles` 注册，不占用 `style.css` 的分组占位。三种牌按种类着色（🔵 行动 / 🔴 陷阱 / 🟢 反击）。
- Explain 属性为 `data-mt-explain`；每张卡牌在运行时注册 `card:<key>` 解释。Explain 按钮由共享 Room Control 在面板收起或手机宽度时停靠到 Room Control，属于共享外壳行为。
- 窄屏（≤520px）下回合回顾表与终局表改为堆叠行，避免表头逐字换行；桌面端（≥861px）手牌卡片放大到 184px 起、显示 4 行牌面文字。

## 接线

- 后端：`game/__init__.py`、`game/tags.py`（filler / push_your_luck / bluffing）、`game/ai_metadata.py`、`game/definitions.py`、`game/dev_order.json`、`app.py`（`_public_bot_action` 分支、bot 终局通知元组、`room:reopen` 守卫元组）。
- 前端：`static/game_assets.js`、`static/index.html`（header / panel / dialog 三处占位与版本号）、`static/app.js`（`renderGameState` 分发）、`static/room.js`（权重、局内隐藏 Reopen）。

## 验证记录

- `python3 -m unittest tests.test_muffin_time`：33 项通过。
- `python3 -m unittest tests.test_game_dev_order tests.test_ai_metadata tests.test_frontend_style_assets tests.test_help_contract`：通过。
- `node --check`（`muffin_time.js` / `app.js` / `room.js` / `game_assets.js`）与 `node scripts/smoke_load.cjs muffin_time`：通过。
- 真实 Chrome（CDP 驱动，本地服务 `http://127.0.0.1:8766`）在 320 / 390 / 1024 / 1440px 四档宽度检查：页面无横向滚动、面板元素无越界、无区块重叠、无 P1/P2 字样；Hint 在 Help 左侧且同一行；Help / Explain / Hint / 弃牌堆对话框均可打开并用 Esc 关闭；手牌点击展开、Cancel 收起；触摸滑动不误选牌；抽牌、Pass、Next Round、选择面板、Confirm End、Reopen 均可真实点击完成；整局从开局打到终局确认再到新开一局。
- `git diff --check`（未暂存与已暂存）：通过。
- 完整套件 `python3 -m unittest`：6776 项，15 项失败，全部落在其他游戏：`tests.test_ark_nova_integration`（5）、`tests.test_ark_nova_maps`（1）、`tests.test_bomb_busters_missions`（4）、`tests.test_halli_galli`（4）、`tests.test_game_tags`（1）。`test_game_tags` 缺的是 `marrakech` 与 `azul_sintra` 的标签，这两项在 HEAD 上即缺失；`ark_nova` 断言的字符串在 HEAD 的 `static/room.js` 中同样不存在。均与 `muffin_time` 无关，本任务未改这些游戏。

## 未验证与已知取舍

- 浏览器验收只跑了 1 名真人 + 2 个机器人的房间，8 人满桌的多人界面未逐一截图。
- 触摸行为在 Chrome 触摸仿真下验证，未在真机上测试。
- 未运行 `tests/game_assets.browser.cjs`（本机没有 Playwright 模块）。懒加载由服务器访问日志确认：首页只请求共享脚本与样式，`muffin_time.{html,css,js}` 在创建房间之后才被请求。
