# task252 · 星露谷物语（Stardew Valley: The Board Game）

## 游戏身份

- 实体桌游：**Stardew Valley: The Board Game**（2021，设计师 Cole Medeiros / Eric Barone，ConcernedApe 授权），1–4 人合作工人放置。
- 中文名：星露谷物语（官方中文版译名；村民名沿用官中，如刘易斯、玛妮、克林特、冈瑟、格斯、罗宾、皮埃尔）。
- BGG：`https://boardgamegeek.com/boardgame/332290/stardew-valley-the-board-game`，averageweight **2.7684**（177 票，2026-12-20 取自 api.geekdo.com dynamicinfo）→ 写入 `static/room.js` 的 `GAME_WEIGHT` 为 2.77，并在 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 登记。
- 平台登记：`game_id = "stardew_valley"`，name "Stardew Valley: The Board Game"，name_zh "星露谷物语"，`min_players = 1`，`max_players = 4`，`turn_mode = "turn"`，合作胜负共享（胜则全员为 `winner_ids`）。
- 规则来源：官方规则书要点（经网页规则摘要核对），见下文「规则摘要」。

## 规则摘要（与实体规则对应）

- **目标**：在季节牌组用完之前完成 4 张爷爷遗愿（Grandpa's Goals）并修复 6 个社区中心房间（每间完成 1 个包裹 Bundle）。
- **季节牌组**：标准局每季 4 张季节卡 + 1 张季末卡，四季共 20 张、16 轮；短局每季 2 张 + 季末卡，共 8 轮，只用 2 张遗愿 + 3 个房间。
- **每轮流程**：
  1. 季节阶段：翻开季节卡，按图标从上到下结算（雨、鱼类迁徙、礼物、宠物游荡、绿/红乌鸦、事件、Joja、出货箱、优质作物）。
  2. 行动阶段：起始玩家起轮流。每回合 **2 个行动**，可选「行动 + 行动」或「行动 + 移动 + 行动」；移动沿途可拾取 1 个采集/树木版块（不消耗行动）。
  3. 回合结束效果：楼梯（弃人数个石头下井一层）、安抚动物（1 爱心，动物翻到开心面）、移除 Joja（1 爱心或 5 金币）、升级起始工具（矿石 + 金币）。
- **7 个地点与动作**：
  - 农场：浇水（作物前进）、采集动物产品（掷动物骰）
  - 小镇：社区中心（翻面/替换/捐赠包裹）、皮埃尔杂货店（买种子并立即种下、卖资源）、交朋友（翻村民卡、送礼得爱心）
  - 深山：探索矿井（掷 2 骰选格子）、建造（罗宾）、湖钓
  - 森林：河钓；海滩：海钓；牧场：买动物（玛妮）
  - 铁匠铺与博物馆：打磨晶球（克林特）、捐赠博物馆（冈瑟，每件 +1 爱心）
- **8 张爷爷遗愿**（每局随机 4 张，数值按人数缩放，与官方一致）：攒下 10×人数 金币、到达矿井第 12 层、博物馆捐赠 2×人数、拥有 2×人数 只动物、累计 3×人数 位朋友、钓起 1×人数 条传说之鱼、建成 1×人数 座建筑、起始工具累计升级 2×人数 次。
- **包裹**：开局全部背面朝上。翻面消耗 = 人数 的爱心；每张包裹卡的每类需求 = 人数 件。完成 1 个包裹得 1 件物品，6 个全部完成得 1 件史诗物品。
- **爱心来源**：交朋友（普通礼物 1、喜欢的类别 2、当季生日再 +1）、博物馆每件 +1、村民礼物效果、季节卡礼物图标。
- **共享与上限**：金币与爱心全队共享，开局 3 金币；每人库存 6 格（背包 +2）；博物馆 8 格（2 列 × 4 行，列满得史诗物品）。
- **难度**：幼苗 Seedling（只完成 4 张遗愿）、诚实农夫 Honest Farmer（遗愿 + 6 包裹，标准）、工匠 Artisan（再加结束时场上无 Joja 板块）。

## 与实体规则的差异（实现取舍）

1. **规划阶段并入回合**：实体规则先有规划阶段（摆棋子、可交易），再行动。本实现让每回合首个行动直接带 `location` 落到任意地点，之后可在两次行动之间移动 1 次。
2. **不做玩家间交易**：每人保留自己的 6 格库存，包裹只能捐自己身上的资源条目。库存相关操作（卖、出货、捐赠、送礼、溢出保留）一律用**资源条目字符串**（如 `"parsnip"`、`"parsnip+"` 表示优质），不用下标，避免多步操作错位。
3. **钓鱼骰**：使用专用 6 面骰（河/湖/海各 2 面），3 颗骰子期望每行动约 1 条鱼；矿井仍用 6 面骰（矿/楼梯/怪物/三种水域）。实体规则的骰面是符号制，这里为了让钓鱼与采矿的产出效率可比而调整。
4. **包裹卡池缩小**：每房间 3–4 张卡，需求以单类别为主、少量双类别（官方是「捐赠次数 = 人数」）。公告栏不要求爱心（官方公告栏需爱心 + 资源），改为混合资源。
5. **职业升级**：每季末抽 2 留 1，上限 3 张、无弃换（官方上限 2、可弃旧换新）。
6. **回合结束效果**：每回合可触发多种且可重复（官方是选 1 种类型、次数不限）。
7. **配偶**：保留人鱼吊坠与结婚，直接给玩家每回合 +1 行动，不单独操作配偶棋子。
8. **默认难度 = 幼苗（sprout）**：机器人整局自玩的实测里，诚实农夫/工匠几乎无法取胜（见「机器人」），所以新房间默认用幼苗模式，诚实农夫与工匠仍可在 Room Control 里选。
9. **事件卡与矿井事件**：简化为资源/金币/爱心/物品效果，不做复杂分支。
10. **随机种子**：所有洗牌与掷骰都走 `base_seed + rng_counter`，同一种子可复现；种子不出现在公开视图里（`hide_config_seed=True`）。

## 开局职业与起始工具

开局每人任选 1 个职业和 1 件起始工具（两者不绑定，可自由搭配）。

| 职业 | 效果 |
| --- | --- |
| 农夫 🌾 | 浇水时作物多前进 1 格。 |
| 渔夫 🎣 | 每次钓鱼多掷 1 颗骰子（与钓竿等级叠加，基础 3 颗 + 钓竿等级 + 渔夫 1）。 |
| 采集者 🌿 | 移动时可以多拾取 1 个采集或树木版块。 |
| 矿工 ⛏️ | 矿井给出矿石时额外获得 1 个。 |

| 起始工具（各 2 级） | 效果 |
| --- | --- |
| 喷壶 🚿 | 1 级：浇水时额外把 1 株作物翻为优质；2 级：浇水时作物多前进 1 格。 |
| 十字镐 ⛏️ | 每升 1 级，探索矿井多掷 1 颗骰子。 |
| 钓竿 🎣 | 每升 1 级，钓鱼多掷 1 颗骰子。 |
| 锄头 🪓 | 1 级：移动时可以多拾取 1 个采集或树木版块。 |

职业与工具的图标、中英文名与说明都来自 `data.json` 的 `professions` / `tools`，经视图 `catalog` 下发，前端 Explain 直接引用。

## 服务端实现

- 文件：`game/stardew_valley.py`（规则引擎 + 机器人 + 视图，约 2900 行）、`game/assets/stardew_valley/data.json`（地点、路径、资源、种子、鱼袋、古物袋、建筑、动物、物品、史诗物品、职业升级、24 位村民、8 张遗愿、6 房间包裹池、Joja 板块、季节卡池、事件、矿井事件、骰面）。
- 配置（Room Control）：`length`（`standard` / `short`）、`difficulty`（`sprout` / `honest` / `artisan`）、可选 `seed`。
- 动作协议（`ACTION_SCHEMA`）：
  - `choose_role` {profession, tool}
  - `act` {location?, act, items?, buy?, sell?, animals?, building?, bug?, ops?}
  - `move` {to, forage[]}
  - `ship` {items[]}（季节卡出现出货箱时）
  - `gift_friend` {friend}（季节卡出现礼物图标时）
  - `resolve` {kind, slot? | card? | option? | gift?/marry?}（quality / crow / upgrade / mine / friend 五类选择）
  - `overflow` {keep[]}（库存溢出时选保留哪些）
  - `end_effect` {kind, animal? | tile?/pay?}
  - `end_turn`、`next_round`、`confirm_end`、`play_again`
- 关键约束：
  - `apply_action` 先在深拷贝上执行，出错即丢弃，保证原子性。
  - `state["pending"]` 串行化五类选择；`_pump` 在无 pending、无 overflow 且 `round_stage != "actions"` 时推进回合开始流程（抽季节卡、结算图标、换季、升级选择）。
  - 换季轮只做季末结算与职业升级选择，下一轮再抽新季第 1 张季节卡（保证标准局正好 16 轮）。
  - 全是机器人时回合结束自动进入下一轮；有真人时必须点 Next Round（`_act_next_round` 收集所有真人）。
  - 终局需所有真人 `confirm_end` 后才出现 `play_again`。
- 公开视图（`get_public_view`）：配置（不含种子）、阶段、轮次/季节/季节卡、共享金币与爱心、当前回合与剩余行动、玩家（职业、工具、库存、物品、升级、朋友）、遗愿进度、包裹（未翻面的不暴露卡面）、田地、鱼道、采集点（未拾取的不暴露内容）、Joja、建筑、动物、博物馆、矿井网格与层数、各地点可用动作、`legal_actions`、日志、终局摘要，以及静态 `catalog`（前端渲染名称/图标/说明用）。

## 机器人

- 入口：`bot_move(state, bot_id)`，先在副本上用 `apply_action` 校验，失败回退到 `end_turn` / `next_round` / `overflow`。
- 策略：按「已翻面包裹的净需求（扣除全队库存）+ 未完成遗愿 + 待翻面房间的爱心缺口」给每个地点动作打分；两步规划（首行动地点 + 相邻地点的次行动与沿途采集）；链条感知（缺动物产品→建鸡舍→买鸡→采集；缺作物→买种→浇水；缺工具升级→下井拿对应层级矿石）；对难以满足的包裹用富余爱心替换；溢出时保留仍有用途的条目。
- 已登记为策略型 AI（`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS`），Select Game 显示 🤖。
- **实测胜率**（全机器人自玩，每组 10 局，种子 `s0`–`s9`，2026-12-20）：
  - 标准长度 · 幼苗：1 人 4/10，2 人 4/10，3 人 2/10，4 人 2/10
  - 标准长度 · 诚实农夫：1–4 人均 0/10（平均完成 3.0–3.4/6 包裹、2.1–2.4/4 遗愿）
  - 标准长度 · 工匠：1 人 1/10，2–4 人 0/10
  - 短局 · 幼苗：1 人 4/10，2 人 5/10，3 人 4/10，4 人 3/10
  - 短局 · 诚实农夫 / 工匠：1–4 人均 0/10
- 结论：机器人适合幼苗模式；诚实农夫及以上难度需要真人带队推进，机器人在该难度下是「会帮忙但赢不了」的搭档，这一点在 Help/Hint 文案与本文件里都如实说明。

## 前端结构

- `static/games/stardew_valley.html`：三个 template 片段（ConfigBox / HeaderActions / Panel），保留在 `static/index.html` 里的空容器中懒加载。
- `static/games/stardew_valley.css`：独立样式，经 `GAME_ASSETS` 的 `styles` 注册；没有改共享 `static/style.css`。
- `static/games/stardew_valley.js`：渲染与交互。
  - 结构：状态栏（季节 / 轮次 / 阶段 / 共享金币与爱心）+ 提示条（点击展开，约 3 秒自动隐藏）+ 左栏（回合按钮、遗愿、背包、季节卡）+ 右栏四个标签页（Valley / Bundles / Farm and mine / Players）。
  - 移动端用 `display: contents` 调整顺序：回合按钮 → 遗愿 → 季节卡 → 棋盘 → 背包。地点卡在 ≥380px 两列、≥1100px 三列；路径信息改为流式单行以压缩手机高度。
  - 行动弹窗：杂货店、社区中心、建造、交朋友、移动；另有必选弹窗（优质作物、矿井选格、背包已满），必选弹窗不能用 Esc 或点遮罩关闭。游戏弹窗只清理自身 `.sv-dialog-inner`，不动共享的 Room Controls 层。
  - 终局面板：位于主棋盘上方，首次显示时自动滚动到可见位置；所有真人 Confirm 后才出现 Play Again。终局时 Confirm / Play Again 只在终局面板里渲染，主操作区隐藏，避免同一对按钮出现两次。
  - 本地化：`renderLabels()` 负责遗愿 / 背包标题与四个标签页文字；非游戏 UI 用英文。
- `static/games/stardew_valley_hints.js`：暴露 `window.getStardewValleyHints(view, language)`，返回 1–4 条带优先级与理由的建议；覆盖开局、回合开始、必选选择、回合中、轮末暂停与终局。
- Help（8 个标签）/ Explain（逐元素解释，解释模式下点击不会触发真实行动）/ Hint（按钮在问号左边）。
- 版本号：`stardew_valley_hints.js?v=1`、`stardew_valley.js?v=8`、`stardew_valley.css?v=6`、`stardew_valley.html?v=2`；首页 `game_assets.js?v=697`。

## 接线清单

- `game/definitions.py` 注册 `GameDefinition`；`game/__init__.py` 导出；`game/tags.py` 的 `GAME_TAG_IDS["stardew_valley"] = ("cooperative", "euro")`；`game/ai_metadata.py` 加入 `STRATEGIC_AI_GAME_IDS`。
- `python scripts/gen_dev_order.py` 刷新 `game/dev_order.json`；`tests/test_game_dev_order.py`、`tests/test_ai_metadata.py`、`tests/test_game_tags.py`、`tests/test_server_hooks.py` 保持通过。
- 前端：`static/games/stardew_valley.html` / `.css` / `stardew_valley_hints.js` / `stardew_valley.js`；`static/game_assets.js` 的 `GAME_ASSETS`；`static/index.html` 的 configBox / headerActions / panel 容器与 `game_assets.js?v=`；`static/app.js` 的 `renderGameState` 分发；`static/games/shared.js` 的开局配置收集；`static/room.js` 的 `GAME_WEIGHT`。
- `scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 增加 BGG 地址。

## 测试与验收

- 后端：`tests/test_stardew_valley.py` 45 项通过（初始化与配置校验、遗愿/包裹人数缩放、合法动作与原子性、包裹翻面/捐赠/替换/完成、爱心与金币、移动与采集、回合结束效果、溢出选择、16 轮/8 轮流程、终局确认与再来一局、机器人整局、序列化往返、视图隐私、SERVER_HOOKS）。
- 契约与注册：`tests.test_help_contract`、`tests.test_frontend_style_assets`、`tests.test_game_dev_order`、`tests.test_ai_metadata`、`tests.test_game_tags`、`tests.test_server_hooks` 全部通过。
- 前端语法与冒烟：`node --check static/games/stardew_valley.js`、`node --check static/games/stardew_valley_hints.js`、`node scripts/smoke_load.cjs stardew_valley`。
- Hint 离线验证：从真实引擎导出 null / setup / turn_start / pending_mine / pending_friend / turn_mid / round_end / game_over 视图，中英文各跑一遍，全部返回 1–4 条带优先级与理由的建议。
- 浏览器验收（无头 Chrome + CDP 驱动，自用服务器端口 8917，1 真人 + 2 机器人短局打通到终局）：
  - 宽度 320 / 390 / 1024 / 1440，中英文两种语言，四个标签页均为 0 个布局问题、无页面横向滚动；终局面板四个宽度 0 问题。
  - 五个行动弹窗在 1440 与 320 均 0 问题（桌面宽 560、手机宽 304）。
  - 交互：提示条点击展开并在约 3 秒后自动隐藏；Hint 显示 4 条带优先级的建议；Help 含 8 个标签；Explain 对地点卡、遗愿、季节卡图标、行动按钮、背包、金币、标签页都给出具体解释，且解释点击不触发真实行动；Esc 可关闭 Hint/Help/Explain，必选弹窗不可被 Esc 或遮罩关闭；轮末必须按 Next Round；终局 Confirm 后才出现 Play Again，Play Again 回到开局设置。最终版本号下又通过界面重新打通一局复核：终局面板在 1440 / 320 均 0 个布局问题，Play Again 只在终局面板里出现一次，点击后回到开局设置。
- 未检查 / 例外：环境没有 Playwright，未运行 `tests/game_assets.browser.cjs`，改用自写 CDP 驱动完成同等浏览器检查；未在真实触屏设备、Safari、Firefox 上验证；诚实农夫 / 工匠难度下机器人胜率很低（见「机器人」），默认难度设为幼苗。
