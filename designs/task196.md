# Task 196: 工厂乐翻天 Factory Funner

新增游戏 `factory_funner`（Factory Funner / 工厂乐翻天），1–6 人同时行动的机器拼装解谜。

## 1. 玩法

- 每位玩家有一块 6×6 的工厂地板。
- 每一轮公开**一台**机器，所有玩家**同时**把它装进自己的工厂（互相看不到对方选的位置）。
- 机器占一格，中央是基础收益 💰，四条边上可能有端口：
  - **空心方块 = 进料口**，需要别人送来原料；
  - **实心方块 = 出料口**，把成品送出去；
  - 颜色是材料种类：🔴 红、🔵 蓝、🟡 黄、🟢 绿。
- 机器可以按 90° 旋转，端口跟着转。旋转免费，且不会改变已选中的格子。
- 机器放下后不能移动或拆除。
- 装不下或不划算时可以 **Pass** 丢掉这台机器，不赚不亏。

## 2. 结算

两个相邻格子的端口**面对面、同颜色、且一个是进料口一个是出料口**时形成一次对接。

> 玩家的钱 = 工厂里**每台机器当前收益**之和。

单台机器的当前收益：

| 项 | 值 |
| --- | --- |
| 基础收益 | 机器中央的 💰 |
| 每个对接上的端口 | +1 |
| 每个没接上的进料口 | −2（外购原料） |
| 每个没人接的出料口 | −1（废料处理） |

关键设计：**每次放置后重算整座工厂**，而不是只结算新机器。因此早先放下的机器会因为后来接上的邻居而升值，这正是这个游戏"提前规划管道"的核心。机器只会越来越多，对接只会越来越多，所以旧机器的收益单调不减。

## 3. 轮次流程

```
placing  ──所有人 place/pass──▶  review  ──所有人 Next Round──▶ 下一轮 placing
                                                                    │
                                              最后一轮 review 结束 ──▶ game_over
```

- `placing`：等待所有人行动。全部完成后进入 `review`。
- `review`：展示本轮每人把机器放在哪、赚了多少（自己的行高亮）。所有人点击 Next Round 才继续。
- 最后一轮 review 完成后进入 `game_over`，按钱排名，钱最多者获胜（平分则并列）。

这一"每轮暂停 + 全员确认"是为了满足 DEV_GUIDE 对按轮次游戏的要求。

## 4. 后端

`game/factory_funner.py`，纯嵌套 dict 状态，模块级 `random`。

- `MACHINE_CATALOG`：28 台手写机器，端口 1–4 个、基础收益 3–8，覆盖各种朝向组合。
- `board_money(board)` / `machine_breakdown(board, r, c)`：唯一的结算入口，`apply_action` 与 bot 共用。
- `rotation_of(cell) = rotation // 90 % 4`，端口边 = `(port.edge + rotation) % 4`。
- 动作：`place_machine{row,col,rotation}`、`pass_machine`、`next_round`。
- `CONFIG_SCHEMA` 只暴露 `rounds`（6–20，默认 12），房间 UI 暂不提供配置框。

### Bot

`bot_move` 遍历所有空格 × 4 个朝向，用 `board_money` 算出放置后的总钱数，取最优；同分时随机挑一个，避免两个 bot 整局互相镜像。若最优收益 ≤ −2 则 Pass。返回 `delay_ms`（600–700ms）控制节奏。

这是 purpose-built 的评估策略，因此已加入 `game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS`，Select Game 会显示 🤖。

## 5. 前端

- `static/games/factory_funner.html`：面板模板（status / layout[factory + rail] / tooltip）。
- `static/games/factory_funner.css`：独立样式，通过 `GAME_ASSETS.styles` 注册。
- `static/games/factory_funner.js`：IIFE，所有全局函数带 `factoryFunner` / `renderFactoryFunnerGameState` 前缀。

要点：

- **布局**：手机单列（机器卡 → 棋盘 → 确认栏 → 结果/玩家），≥900px 变成"棋盘 + 右栏"。棋盘宽度取 `min(100%, 520px, calc(100vh - 300px))`，矮视口（≤640px 高）再收到 `100vh - 360px`，保证状态条、机器卡、棋盘、确认栏同屏。
- **预览**：客户端完整复刻服务端的结算公式，选中格子后直接显示这次放置的 💰 增减和对接数，服务端仍是唯一权威。
- **原地确认**：点空格 → 格子内显示预览、下方确认栏给出 ↺ ↻ / Place / Cancel；点面板空白处取消。
- **Help / Explain**：走 `shared_help.js` 的 `obgCreateHelp` / `obgCreateExplain`。Explain 文案既有静态键，也有 `dyn_machine` / `dyn_cell_r_c` 这类每次渲染重建的动态键，用来解释"当前这台机器"和"格子里这台机器现在的收益构成"。
- **滚动 vs 点击**：pointerdown/move/up 记录位移，超过 10px 视为滚动并吞掉随后的 click；每次按下都会先复位标志，避免过期标志吞掉真实点击。

## 6. 与实体版的差异

实体 Factory Funner 是六角格 + 实时抢机器（每轮公开与人数相同的机器，所有人同时抢）。本实现改为**每轮一台机器、所有玩家装同一台**，理由：

- 同时行动下不需要处理"两人抢同一台"的冲突，规则与 bot 都更简单；
- 更贴合"每翻一个板块就要解一道题"的单人体验，也直接支持 1 人开局；
- 方形格 + 四向端口在手机上更容易读。

## 7. 验收记录

- `python -m unittest tests.test_factory_funner`：26 项，覆盖注册、schema、结算、对接、旋转、轮次流程、公开视图、序列化、bot。
- 共享契约：`tests.test_room_session`、`test_help_contract`、`test_game_picker_contract`、`test_game_tags`、`test_game_dev_order`、`test_ai_metadata`、`test_game_updated_at`、`test_frontend_style_assets` 全绿。
- 浏览器验收（Playwright + 本机 Chrome，脚本 `tmp/ff_ui_check.cjs` / `tmp/ff_flow.cjs`）：
  - 宽度 1440×900 / 1024×768 / 390×844 / 320×568 均无横向溢出、无区块重叠、棋盘保持正方、棋盘与确认栏同屏。
  - Help 五标签、中英切换、Esc 关闭；Explain 高亮 50 个控件、点击只弹解释不触发原功能、Esc 退出；非交互符号点击出提示并在 3 秒后自动消失；12 轮对局可走到终局排名。

## 8. 修复记录

### 8.1 旋转被画成翻转（已修）

端口绘制与端口列表把**角度**直接参与端口边号的取模：

```js
const edge = (port.edge + rotation) % 4;   // rotation 是 0/90/180/270
```

端口边号只有 0–3，于是 `90 % 4 = 2`、`180 % 4 = 0`、`270 % 4 = 2`：点一次 ↻ 画出来像转了 180°，点第二次又回到原样，看起来就是"翻转"。而结算走的是正确的四分之一圈，导致**画出来的端口和预览的 💰 增减对不上**。

修复：新增 `quarterTurns(rotation)` 作为唯一换算入口，`renderPorts` / `describeMachine` / 端口列表统一按"传入角度、内部归一化"处理；已落子格改传 `cellData.rotation`（角度）而不是 `rotationOf(cell)`（四分之一圈）。

回归校验（`tmp/ff_rot.cjs`）：四个朝向渲染出的 `(edge, kind, color)` 必须等于 `(catalog edge + turns) % 4`，且客户端预览的 💰 增减必须等于服务端结算出的 delta。

### 8.2 共享 Explain 会误触发原功能（已修）

`static/games/shared_help.js` 的 Explain 模式存在缺陷：`onPointerUp` 在展示解释前就 `setActive(false)`，随后到达的 `click` 因为 `active` 已是 false 而不再被拦截，导致**解释的同时仍然触发了原功能**。已加入 `swallowNextClick` 标志，只吞掉紧随其后的那一次 click。该文件被所有游戏共用，修复对全部游戏生效，`index.html` 中 `shared_help.js?v=` 已相应升版。

### 8.3 真实点击偶发被吞（已修）

游戏自身的滚动/点击守卫在 `window blur` 时把 `suppressClick` 置为 true，而只有 `pointerdown` 会复位。某些输入路径不产生 pointer 事件，于是这个过期标志会一直吞掉后续真实点击。已改为在 `pointerdown` / `mousedown` / `touchstart` 都复位，并去掉 blur 时的置位。
