# Task 93 - Emerald Skulls（翡翠骰骨）实现方案

## 1. 任务结论

在 OpenBoardGame 中新增 `Emerald Skulls`，内部游戏 ID 使用 `emerald_skulls`，中文名使用《翡翠骰骨》。首版实现官方多人基础模式：2-6 人、4 张标准下注牌、买骰、实时下注、递增层级放骰、骷髅万能面、鼻子重掷、重掷方块、5 种出局结果、3 种大奖、按下注先后结算，以及齿轮池耗尽时结束游戏。

首版不实现单人对手牌、进阶下注牌和 7-8 人扩展。这些模块不会改变多人基础状态机，后续可在 `betting_mode` 配置与独立数据目录中追加。创建房间列表明确显示 2-6 人，Help 中也明确标注当前范围，避免把未实现内容误写成已支持。

实现必须满足以下项目约束：

- 服务端权威保存随机数、骰池、下注顺序、齿轮与重掷方块，并只接受当前阶段合法的动作。
- 回合结算后进入 `turn_result`，所有真人点击 **Next Turn** 后才开始下一名投骰手的回合；Bot 自动确认。
- 游戏结束后保留最终盘面和完整结算摘要，并由所有玩家确认 **Play Again** 后重开。
- 前端主要逻辑放在 `static/games/emerald_skulls.js`，所有浏览器全局名称带 `emeraldSkulls` 前缀。
- 严格遵守 `FRONTEND.md` 与 `designs/task40.md`：Help / Explain、Explain 捕获与 disabled 按钮解释、Esc 退出、点击空白取消骰子选择、Emoji 货币/资源、移动端紧凑布局、日志滚动、无横向页面滚动。
- 不使用商业 Logo、规则书页面、卡图、版图扫描、产品摄影或商业字体；骷髅盘、骰子和下注牌全部由 HTML/CSS 与 Emoji 重绘。

## 2. 规则来源与数字版边界

### 2.1 已核对来源

- Thunderworks Games 官方产品页：<https://thunderworksgames.com/products/emerald-skulls-board-game>
- Thunderworks Games 官方英文规则：<https://cdn.shopify.com/s/files/1/0525/7753/4134/files/ES-Rulebook-Web.pdf?v=1731352923>
- BoardGameGeek：<https://boardgamegeek.com/boardgame/421762/emerald-skulls>

官方资料确认：游戏为 1-6 人、约 30-45 分钟；多人游戏中玩家轮流成为投骰手，其余玩家在投骰手持骰、掷骰前实时下注。基础规则齿轮池为每名玩家 40 枚；2 人 80、3 人 120，依此类推。

### 2.2 首版规则范围

每回合包含：

1. **Buy Dice**：投骰手免费取 3 骰，或花费 `1 / 3 / 6 / 10` 枚齿轮使用 `4 / 5 / 6 / 7` 骰。
2. **Allow Bets**：其他玩家各有 2 个下注标记，可在本回合不同次掷骰前下注；下注落下后不能移动。
3. **Roll**：投骰手掷骰池中所有骰子。
4. **Place / Reroll**：选择一个合法层级，放置至少 1 颗该点数或万能骷髅骰；也可消耗重掷方块，或从鼻子取回一颗普通 3 点骰后重掷。
5. **Check**：得到 Bust Out、Chicken Out、Gem Out、Run Out 或 Double Out；否则继续开放下注并再掷。
6. **Payout**：先结算投骰手，再依下注牌编号、牌内左侧后右侧、每叠下注由早到晚结算。

只有一次掷骰所得的一个层级可以被放置；不要求把该层级所有可放骰都放下。已达到的最高层级形成下限，之后只能放同层或更高层。眼睛最多 2 骰，额头宝石最多 1 骰；下颚、上颚、鼻子不限（但全局只有 7 骰）。

### 2.3 数字版明确裁定

- Socket.IO 到达服务端的顺序就是实时下注顺序；同一下注位先到者获得更高赔率。服务端回传 `sequence`，所有客户端看到相同顺序。
- `await_roll` 阶段投骰手点击 **Roll Dice** 即关闭本次下注窗口。界面持续提示投骰手给其他玩家合理下注时间，但不强制倒计时。
- 骰子使用稳定 ID `die-1` 到 `die-7`。服务端以 `seed + rng_counter + purpose` 生成确定性结果，存档恢复后不会重复或跳过随机结果。
- 万能骷髅骰在放置时记录其选定层级；鼻子重掷不能取回万能骰。
- 若一次掷骰没有任何合法放置，但仍可使用重掷能力，投骰手可以重掷或点击 **Accept Bust**；没有可用重掷时立即爆掉。
- 使用重掷方块时，若总共还未使用 7 颗骰，就从供应加入 1 骰；已经使用 7 骰时仍允许仅重掷当前骰池。
- 使用鼻子重掷后，即使鼻子层已没有骰，最低可放层仍为 3。
- Double Out 同时满足 Gem Out 与 Run Out，因此对应的基础下注都可中奖；其余下注按各自条件独立判断。
- 每名下注者每回合有 2 枚筹码，可在同次或不同次掷骰前下注，但同一个标准下注位置（某张牌的一侧）每人每回合只能放 1 枚。同张牌左右两侧可以各押 1 枚，不同玩家仍可在同一侧按先到顺序叠放。放下后不能移动。
- 结算中齿轮池不足时，当前收款人拿走剩余全部齿轮，后续款项不再支付，游戏立即结束。
- 平局依次比较重掷方块数量、最近担任投骰手者；仍无法区分则共同获胜。

## 3. 标准下注与结算数据

标准下注固定为服务端常量，前端只渲染服务端给出的结构：

| 编号 | 左侧下注（先结） | 赔率 | 右侧下注 | 赔率 |
| --- | --- | --- | --- | --- |
| 1 | Pick n' Bust：至少挖鼻 1 次后 Bust Out | 10 / 8 / 5 | Mad Nargash：仅以万能骰达成 Gem Out | 8 / 5 / 3 |
| 2 | Grim Grin：只在牙齿层达成 Run Out | 5 / 3 / 2 | Emerald Skull：7 骰 Full Skull Double Out | 10 / 8 / 5 |
| 3 | Busted Fowl：Bust Out 或 Chicken Out | 5 / 3 / 2 | Final Jewel：Gem Out | 2 / 1 |
| 4 | Empty Hands：Run Out | 2 / 1 | Empty n' Shiny：Double Out | 5 / 3 / 2 |

表中赔率按筹码到达顺序从左至右列出，越早下注收益越高。

大奖是投骰手可选的结算方式，若同时满足多个，只能从标准结算与所有已满足大奖中选一个：

- **Mad Nargash**：Gem Out 且版图上全为万能骰；每颗已放万能骰 5 齿轮。
- **Grim Grin**：Run Out 且骰子只在两层牙齿；每颗普通 1/2 点骰 3 齿轮，万能骰不计分。
- **Emerald Skull**：Double Out 且为 Full Skull（牙齿共 3、鼻子 1、眼睛 2、宝石 1）；固定 30 齿轮。

标准投骰手逐骰收益：

| 层级 | Chicken / Gem Out | Run / Double Out |
| --- | ---: | ---: |
| 💎 宝石 | 3 ⚙️ | 5 ⚙️ |
| 👁️ 眼睛 | 2 ⚙️ | 5 ⚙️ |
| 👃 鼻子 | 1 🟩 | 1 🟩 |
| 🦷 上颚 | 1 ⚙️ | 2 ⚙️ |
| 🦷 下颚 | 1 ⚙️ | 1 ⚙️ |

万能骰仅在 Gem Out / Double Out 时按所放层级计入标准收益；Chicken Out / Run Out 时忽略万能骰。

## 4. 服务端设计

新增 `game/emerald_skulls.py`，实现 `EmeraldSkullsGame` 的 `init_game`、`get_legal_actions`、`apply_action`、`get_public_view`、`bot_move`、`serialize` 和 `deserialize`。

### 4.1 状态结构

```python
{
    "version": 1,
    "game_id": "emerald_skulls",
    "config": {"seed": "...", "betting_mode": "standard"},
    "turn_order": ["p1", "p2"],
    "active_player_id": "p1",
    "phase": "buy_dice",
    "turn_number": 1,
    "gear_supply": 80,
    "players": {
        "p1": {"gears": 0, "reroll_cubes": 0, "bets": [], "ready": False}
    },
    "chosen_dice_count": None,
    "dice_cost": 0,
    "dice": [
        {"die_id": "die-1", "face": None, "zone": "supply", "level": None}
    ],
    "minimum_level": 1,
    "nose_picks": 0,
    "bet_sequence": 0,
    "bet_stacks": {"<bet_id>": []},
    "result": None,
    "payout_options": [],
    "turn_result": None,
    "review_ready": [],
    "activity": [],
    "game_over": False,
    "winner_ids": []
}
```

骰子在 `pool / rolled / board` 三个区域之一，状态断言检查 7 个稳定 ID 恰好各出现一次。`result` 只在出局后产生；若有多个投骰手结算选项，先进入 `choose_payout`，否则服务端直接结算并进入 `turn_result`。

### 4.2 动作

- `buy_dice {count}`
- `place_bet {bet_id}`
- `roll`
- `place_dice {level, die_ids}`
- `spend_reroll_cube`
- `pick_nose {die_id}`
- `continue_roll`
- `chicken_out`
- `accept_bust`
- `choose_payout {option_id}`
- `next_turn`
- `play_again`

`place_bet` 可与投骰手的顺序动作并发到达，但只在服务端仍处于 `await_roll` 时有效。动作 schema 对骰子数量、层级、稳定 ID、下注 ID、额外字段与类型做严格约束；业务层再次校验所属玩家、阶段、余额、容量和可放性。

### 4.3 Bot

- 买自己能承受的 3-5 骰，保留至少 1 齿轮。
- 下注优先选择仍有最高赔率空位、且与当前盘面仍相容的结果。
- 放骰时用“避免立即爆掉 + 预期标准收益 + 可达大奖”排序；低收益高风险时 Chicken Out。
- 有 Bust 风险时优先使用已持有的重掷方块，其次合法挖鼻；结果回顾自动确认。

Bot 不读取客户端不可见信息，也不修改随机结果。

## 5. 前端与交互

### 5.1 页面结构

在现有游戏页中新增：

- 顶部状态条：投骰手、阶段、回合、齿轮池。
- 玩家横向自适应卡片：名称、⚙️ 齿轮、🟩 重掷方块、剩余下注标记、确认状态。
- 中央原创骷髅盘：5 个自上而下的层级槽，用 `💎 / 👁️ / 👃 / 🦷`、层级数字、颜色和轮廓共同区分。
- 骰盘：绿色 CSS 骰子，普通面显示 `Ⅰ-Ⅴ`，万能面显示 `💀`；可放骰可点选，选中后显示半透明蒙版与 `Place`。
- 标准下注牌：2×2 响应式网格；每侧显示条件、赔率位和按先后排列的玩家标记。
- 操作坞：只显示当前阶段相关的 1-3 个主要按钮，不需要输入 JSON。
- 回合结算卡：本回合结果、投骰手收益、每个中奖下注、未支付款项和 Next Turn 确认进度。
- 可滚动 Game Log。

页面在桌面使用盘面 + 下注双栏；小于 820px 改为单栏，下注牌 2 列；小于 520px 改为 1 列，按钮在可容纳时保持一行两个。任何区域都设置 `min-width: 0`，长名字截断，禁止横向页面滚动。

### 5.2 Help / Explain

Help 包含目标、完整回合、放骰限制、5 种结果、标准结算、3 种大奖、下注先后、游戏结束与首版范围。

Explain 模式为以下元素提供说明：买骰按钮、Roll、骰子、每个骷髅层、两种重掷、Chicken Out、Accept Bust、下注侧、赔率叠、大奖选择、Next Turn、玩家资源与日志。进入模式后：

- 有解释的控件显示虚线高亮和问号光标。
- 无解释按钮仍拦截原功能但不改变外观。
- 使用捕获阶段 `pointerdown` + 坐标命中，使 disabled 按钮仍可解释。
- 点开一次解释后自动退出；Esc 可退出 Explain 或关闭最上层对话框。

点击骰盘、骷髅盘与操作坞之外的空白区域会清除当前骰子选择，不增加 Clear Selection 按钮。

## 6. 注册与集成

- `game/__init__.py` 与 `game/definitions.py`：导入并注册 `EmeraldSkullsGame`。
- `game/definitions.py`：新增严格 action/config JSON Schema。
- `game/tags.py`：标签为 `filler`、`push_your_luck`、`auction`。
- `game/dev_order.json`：运行 `python scripts/gen_dev_order.py` 后纳入新 ID。
- `scripts/bgg_weight_scrape.py`：加入 BGG URL；`static/room.js` 使用抓取到的 2 位小数 weight。
- `static/index.html`：新增 header actions、游戏面板、Help/Explain 弹窗与脚本标签。
- `static/app.js`：仅加入全局游戏面板切换和状态渲染分发。
- `static/style.css`：新增 `.emerald-skulls-*` 命名空间样式。

## 7. 测试与验收

新增 `tests/test_emerald_skulls_game.py`，至少覆盖：

- 2-6 人初始化、齿轮池与确定性随机。
- 买骰价格和余额限制。
- 实时下注的数量、同一玩家同侧不可重复、同张牌左右各一枚、不同玩家同侧叠放、容量、顺序与不可移动。
- 普通面/万能面放置、单层限制、递增层级、眼睛/宝石容量。
- 重掷方块加骰、7 骰上限、鼻子取回限制与最低层保留。
- 5 种结果及 Double Out 同时满足 Gem/Run 条件。
- 标准逐骰结算、万能骰计分差异、鼻子方块奖励。
- 3 种大奖识别与投骰手选择。
- 8 个标准下注条件、赔率叠顺序和结算牌序。
- 齿轮池中途耗尽、胜者和平局规则。
- 所有真人 Next Turn 后才换回合、Bot 自动确认、Play Again。
- 公共视图不泄漏下一次随机结果，存档往返保持状态且拒绝损坏数据。

运行：

```bash
python -m unittest tests.test_emerald_skulls_game
python -m unittest tests.test_game_dev_order tests.test_game_names tests.test_game_tags tests.test_frontend_script_names
```

前端人工验收使用桌面约 1280px、手机约 390px 两种视口，检查 Explain 对 disabled 控件、Esc、空白取消选择、长日志滚动、结算停顿、无重叠和无横向滚动。

## 8. 下注限制与名称一致性修正（2026-11-22）

- 重新核对官方规则第 13 页 Betting Rules：每回合最多两注，可在同次掷骰前使用，但标准牌每一侧每人只能下注一次。原先允许同一玩家在同侧连放两枚的裁定有误，现由服务端在可用下注列表中排除该玩家已押位置。不同次掷骰也不会解除限制，下一名投骰手的回合才清空。存档已有下注保留，不追溯撤销历史押注。
- 保留官方下注牌名称，并在条件中明确对应出局结果：最终宝石 / Final Jewel 对应宝石出局 / Gem Out，两手空空 / Empty Hands 对应空手出局 / Run Out，空手闪耀 / Empty n' Shiny 对应双重出局 / Double Out。Double Out 仍同时满足 Gem Out 和 Run Out 下注条件。
- 下注牌、大奖选择与结算明细使用同一份中英文名称和图标。Help / Explain 同步说明同侧限一枚，Help 的出局结果使用与结算相同的标签。
- 回归覆盖服务端拒绝重复动作且状态不变、公开视图禁用、存档往返、重新开放下注不重置同侧限制、新回合重置、同牌左右各一注、其他玩家叠放，以及浏览器中的名称对应和禁用解释。
- 验收：`python3 -m unittest tests.test_emerald_skulls_game tests.test_emerald_skulls_ai tests.test_frontend_style_assets tests.test_help_contract` 共 46 项通过。游戏脚本与浏览器脚本的 `node --check`、`node scripts/smoke_load.cjs emerald_skulls` 和 `git diff --check` 通过。
- Chrome / Playwright 覆盖 320、360、390、393、768、1024、1440px 共 140 组阶段与宽度组合，并验证三种大奖选择及结算同名、已押侧禁用和 Explain、同牌另一侧可用、重新开放下注、触摸滚动、不下注、重连、机器人等待全部真人决定、Help / Esc、结算确认和提示。人工查看 320 / 390 / 1024 / 1440px 截图，无文字溢出或重叠。截图位于忽略目录 `tmp/emerald-skulls-ui/`。
- 本次相关布局及交互验收通过；未进行整个既有游戏的全面合规审计，未覆盖实体手机或 Safari / Firefox。未修改其他游戏的既有工作区改动。

## 9. 局势 Hint（2026-12-08）

- 顶栏新增 Hint，位于 Help 问号左侧。320px 时压缩游戏标题，Hint、问号和 Reconnect 不换行。按钮及弹窗由游戏模板按需加载。
- 建议基于当前玩家公开视图和合法动作，覆盖买骰、押注或跳过、放置组合、两种重掷、继续或收手、大奖选择、结算确认、再来一局及等待。每条显示优先级、当前可执行的具体工作及理由，包含成本、剩余手骰、放置下限、收益与风险，不执行任何行动。
- 前三条直接显示，其余合法选择折叠。开着的 Hint 随服务端状态和 pending 状态更新，不保留上一阶段建议。支持 Close、遮罩关闭、Esc、焦点循环与返回入口，退出游戏时关闭。
- 前端启发式计算、模拟边界及测试记录见现有 `designs/emerald_skulls_ai.md` 的 Hint 小节。服务端规则和机器人策略均不改变，不新增接口、模型、密钥或依赖。


## 2026-12-06 Help 布局统一

为原先未分 Tab 的 Help 增加双语三句基本规则，并按原有完整规则标题拆分章节；通过独立 `_help.js` 注册到共享 Help，保留原来的 Explain、tooltip 和按需加载依赖。保留完整英文规则，并补充中文押注、风险、大奖及结算章节，不改变下注或结算。

标题栏与章节栏固定，仅正文滚动；中／英／Close 单行紧凑排列。切换章节重置正文滚动，保留 Escape、关闭回焦与打开后返回基本规则，不修改游戏规则或服务端动作。

本游戏已纳入 Chrome 320、390、1024、1440px 的中英文、全部章节、滚动与关闭交互检查。完整修改文件、测试命令、结果及未测平台见 [共享验收记录](task185.md#2026-12-06-help-布局统一验收)；本记录不代表完整对局或全平台验收。

## 10. Hint 迁移到共享对话框（2026-12-09）

- Hint 改由 `window.obgCreateHint`（`static/games/shared_help.js`）渲染：删除 `#emeraldSkullsHintModal` 模板、`#emeraldSkullsHintContent`、`#emeraldSkullsHintCloseBtn` 以及脚本中开关、遮罩、Esc、Tab 焦点循环和 `aria-expanded` 的处理。标题、中／英切换、Close、Esc、背景点击、焦点返回与 `<details>` 展开状态由共享组件负责。
- `emerald_skulls_hints.js` 的 `build(view, { pending, lang })` 增加 `lang`（默认 `zh`）：摘要、标题、理由、注意事项和楼层名称全部双语，`render(lang)` 只按传入语言生成。中文措辞保持原样；英文沿用 Help / Explain 中既有的英文术语（Lower jaw / Upper jaw / Nose / Eyes / Gem、Chicken Out、Press Your Luck、Pick a Nose 等）。
- 下注牌说明 `bet.description` 服务端只有英文，中英文提示都直接使用该字段。
- 状态变化调用 `hintWidget.refresh()`，清空状态或隐藏顶栏时 `hintWidget.close()`；Explain 模式的点击拦截改为放行 `.obg-hint-dialog`。
- CSS：删除只服务于旧弹窗外壳的 `.emerald-skulls-hint-dialog`，提示内容样式改为共享深色对话框的配色。
- 未验证：`tests/emerald_skulls.browser.cjs` 已按共享对话框更新并通过 `node --check`，但本机没有 Playwright，未实际运行；`node tests/emerald_skulls_hints.cjs` 9 组通过，`node tmp/hint_check.cjs emerald_skulls` 42/42 通过。`static/game_assets.js` 中本游戏的 scripts（`emerald_skulls_hints.js`、`emerald_skulls.js`）/ styles / markup 版本号需由中心统一 bump。

## 11. Hint 措辞精简（2026-12-09）

- 只改 `static/games/emerald_skulls_hints.js` 与 `static/games/emerald_skulls.js` 的提示文字，不改模拟、评分、排序与 HTML/CSS 结构。
- 每条建议改为「一个动作句 + 一句理由」：`reasons` 压到 1 条；删除标题里的「优先级 N ·」前缀、`模拟收益指标约 X`、押注命中率的模拟表述，以及注意事项里的 `启发式 / 不保证收益` 说法。
- 放置建议把要选的第几颗骰子写进标题，理由只留结果（直接达成出局与应得）或后果（下限不能回低层）；押注理由只留位置与赔率。
- 测试：`node tests/emerald_skulls_hints.cjs` 9 组通过，`node --check` 通过，`node tmp/hint_check.cjs emerald_skulls 2` 46/46 通过。`tests/emerald_skulls.browser.cjs` 的三处提示文字断言已按新措辞更新，但本机无 Playwright，未实际运行。
