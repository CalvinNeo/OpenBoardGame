# task250 · 摩天大楼（GoTown）

## 游戏身份

- 实体：**Helvetiq《GoTown》**（2017，设计师 Morten & Alexander Bonavent，美术 Michèle Reymond，2–4 人，约 20 分钟，6+）。
- 中文版《摩天大楼》由鳐鳐鱼/葛兰达代理（货号 GT003，54 张牌小盒）。
- 用户口头说的是「oink 小盒桌游」，但 Oink Games 官方目录里没有同名产品，因此按 Helvetiq 版规则实现。
- BGG：`https://boardgamegeek.com/boardgame/235252/gotown`，averageweight **1.31**（已写入 `static/room.js` 的 `GAME_WEIGHT` 与 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS`）。
- 规则来源：官方中文规则 PDF 两页（图片型），逐页渲染后读出。

## 配件（54 张）

| 类别 | 数量 |
| --- | --- |
| 楼层卡 1–8 | 各 4 张，共 32 张 |
| 问号百搭卡 | 4 张 |
| 看门狗 | 4 |
| 骨头 | 2 |
| 凿岩锤 | 3 |
| 拆除球 | 1 |
| 奶昔 | 3 |
| 甜甜圈小车 | 1 |
| 小偷 | 3 |
| 神偷 | 1 |

## 规则

- 目标：每层由 2 张并排楼层卡组成，两张点数相加等于 9。先建完目标层数的玩家立刻获胜（标准 5 层，短局 4 层）。
- 设置：每人 5 张，其余为抽牌堆，旁边放弃牌堆；随机起始玩家，按座位顺序轮流。
- 回合：① 回合开始抽 1 张（已有 8 张手牌则不抽）；② 可按任意顺序打出任意数量卡牌，也可以不打；③ 回合结束时手牌少于 3 张则补到 3 张，≥3 张不补。牌堆空则洗回弃牌堆。
- 行动：
  - **建层**：打出两张相加为 9 的楼层卡，并排放在自己面前，可叠在已有楼层上。
  - **偷牌建层**：出 1 张数字牌 + 偷对手顶楼 1 张牌，两牌之和为 9；被偷者顶楼剩下的那张弃置，该层消失；只能偷顶楼且该层无看门狗；偷来的牌立刻打出。
  - **百搭牌**：可与任意一张数字牌组层，不能两张百搭组合；不能先出百搭牌再去偷牌；被偷走的百搭牌保留原代表值。
  - **看门狗**：放在已建楼层旁保护该层，不能被偷卡或被凿岩锤摧毁。
  - **骨头**：引走一只看门狗，骨头与看门狗都弃置。
  - **凿岩锤 / 拆除球**：摧毁对手顶楼，两张楼层卡都弃置；凿岩锤不能拆有看门狗的楼层，拆除球可以。
  - **小偷**：选一位对手，暗抽其 1 张手牌加入自己手牌。
  - **神偷**：从每位对手手牌各偷 1 张；偷来的牌本回合可打出也可留下。
  - **奶昔**：放到一位对手面前，该玩家下一回合只弃置奶昔，不抽牌、不补牌。
  - **甜甜圈小车**：其他所有玩家跳过回合，自己完成当前回合后再进行一个新回合。

## 规则取舍（官方中文规则未写明处）

1. 每层最多放 1 张看门狗；看门狗只能放在**自己**的楼层上。
2. 凿岩锤和拆除球只能拆**对手**的顶楼；被拆楼层的看门狗（仅拆除球能拆到有狗楼层）一并弃置。
3. 偷楼层卡只能偷顶楼且该层无狗；偷走一张后顶楼剩下的一张弃置，该楼层消失；被偷的百搭牌保留原代表值。
4. 百搭牌不能与另一张百搭牌组层；不能先出百搭牌再去偷牌；可以从对手顶楼偷百搭牌（需打出与其代表值互补的数字牌）。
5. 奶昔和甜甜圈的待跳过标记可叠加显示，但只跳过一次回合：轮到被跳过的玩家时，弃置其面前全部奶昔牌并清掉跳过标记，不抽牌、不补牌。甜甜圈小车给的额外回合同样受此规则约束（若自己面前有待跳过标记，额外回合会被跳过）。
6. 甜甜圈小车：所有对手各得 1 个跳过标记；自己结束当前回合后先补到 3 张，再开始一个完整回合（按规则抽 1 张）。
7. 抽牌堆空时洗回弃牌堆；牌堆与弃牌堆都空则不再抽。
8. 达成目标层数立即结束，回合内不再有后续行动。
9. 死局保护：牌堆与弃牌堆都空且没有任何玩家还能建层、偷牌、拆除、偷手牌或用骨头时，以当前层数最多者为胜（并列共享）；连续多轮全员空过也按同样方式结束。
10. 不提供主动弃牌动作（规则书没有写）。

## 服务端实现（`game/skyscraper.py`）

- `game_id = "skyscraper"`，`min_players = 2`，`max_players = 4`，`turn_mode = "turn"`。
- 配置：`target_floors` 取 4 或 5（默认 5），可选 `seed`；`hide_config_seed=True`。
- 动作（`ACTION_SCHEMA`）：`build`（`cards` 两张）、`steal_build`（`card_id`/`target_player`/`target_card_id`）、`watchdog`（`card_id`/`floor_index`）、`bone`（`card_id`/`target_player`/`floor_index`）、`demolish`（`card_id`/`target_player`）、`thief`（`card_id`/`target_player`，神偷不带目标）、`milkshake`（`card_id`/`target_player`）、`donut`（`card_id`）、`end_turn`、`confirm_end`、`play_again`。
- `_options(state, pid)` 统一计算合法目标，只读自己的手牌和公开桌面信息，同时供 UI、bot 和服务端校验使用。
- 随机性：`_rng(state)` 用 `base_seed` 加递增计数器派生 `random.Random`，存档后可复现。
- 终局：`phase="game_over"`；bot 自动视为已确认；真人先发 `confirm_end`，全部真人确认后任一真人可发 `play_again`（原地重开，保留玩家与目标层数、换新种子）。
- 隐私：公开视图只给对手的手牌张数；偷手牌的事件与日志只记录「谁被偷」，不记录牌面；`bot_action_visibility` 用可调用对象剥掉手牌 card id。
- `SERVER_HOOKS`：`hide_config_seed`、`bot_action_visibility`、`active_game_guard="unfinished"`、`blocks_save_download`、`blocks_room_load`、`restore_for_reconnect`、`run_bots_on_reconnect`、`notify_confirmed_end`、`requires_confirmed_end_to_reopen`（未终局时禁止从 Room Control 重开，避免绕过确认直接弃局）。

## Bot 设计（简单启发式，内联在本文件）

- 只使用 `_options` 给出的合法目标与公开信息，不读取对手手牌或牌堆。
- 打分选最高分动作，低于 30 分直接结束回合：
  - 建层 100（用百搭牌扣 12）。
  - 偷牌建层 92 + 3×对手层数，对手差一层获胜时 +8。
  - 拆除 58 + 10×对手层数，对手差一层获胜时 +30，凿岩锤比拆除球优先。
  - 甜甜圈小车 52 +（有威胁对手时 36）+ 4×对手最高层数。
  - 奶昔 46 + 8×对手层数，对手差一层获胜时 +32；已有奶昔标记的对手不再重复给。
  - 偷手牌 34 起，手牌少于 3 张时 +25。
  - 骨头只在能配合拆除或偷牌时才出。
  - 看门狗只放在自己的顶楼。

## 前端

- 文件：`static/games/skyscraper.html`、`skyscraper.css`、`skyscraper.js`、`skyscraper_hints.js`。
- 布局：状态条（状态 / 目标层数 / 牌堆 / 弃牌堆）→ 行动播报 → 所有玩家塔楼网格（名字 + 颜色形状标记、手牌张数、楼层牌、看门狗、奶昔/跳过标记）→ 自己的手牌区（含 End turn 与操作提示）→ 终局面板 → 可折叠行动记录。玩家主体直接放在游戏面板里，没有额外的根容器框。
- 交互：点手牌 → 合法目标高亮（手牌对子 / 对手顶楼牌 / 整座对手塔 / 自己的楼层）→ 点目标后在原地弹出 Confirm / Cancel 蒙版；点牌和目标以外的任何位置或按 Esc 取消选择；无需目标的牌（甜甜圈小车、神偷）点一下即出蒙版，Cancel 会直接取消选择；End turn 是大按钮，不需要二次确认。
- 未开局时游戏面板只显示状态条、等待提示和空的塔楼区，手牌区与 End turn 隐藏。
- 开局配置下拉框带 dirty 标记：玩家在配置卡里动过之后，房间状态更新不再覆盖它，离开大厅后才重新同步服务端配置。
- 开局配置（目标层数 4/5）只放在 Room Control 的配置卡 `#skyscraperConfigBox`，开始后隐藏。
- Help 用共享 `obgCreateHelp`，中英双语、顶部 tab、三句基本规则（win/turn/key）；Explain 用共享 `obgCreateExplain` 逐元素解释；Hint 用 `obgCreateHint`（💡，放在 Help 左边），由 `getSkyscraperHints` 结合局势给优先级和理由。
- 终局面板：获胜者、结束原因、每位玩家的层数与 7 项统计、所有真人的确认进度，Confirm 全部完成后才出现可点的 Play Again。
- 提示：非交互元素电脑悬停显示说明，手机点击后 3 秒自动消失；可交互目标不弹浮动提示。Esc 退出 Explain、关闭弹窗、取消选择。
- 轮到自己且房间控制收起时，房间控制显示红边。

## 接线

- `game/__init__.py`、`game/definitions.py`：导入并注册 `SkyscraperGame`（显示名 GoTown，中文名 摩天大楼）。
- `game/tags.py`：`skyscraper` → `("filler",)`。
- `game/ai_metadata.py`：加入 `STRATEGIC_AI_GAME_IDS`。
- `static/game_assets.js`：登记脚本、样式、模板；`static/index.html` 补 `#skyscraperConfigBox`、`#skyscraperHeaderActions`、`#skyscraperPanel` 并升版。
- `static/app.js`：按 `gameType === "skyscraper"` 分发；`static/games/shared.js`：`emitRoomStart` 带上 `getSkyscraperConfig()`。
- `static/room.js`：`GAME_WEIGHT.skyscraper = 1.31`；`scripts/bgg_weight_scrape.py`：加 GoTown 页面。
- `game/dev_order.json`、`game/updated_at.json`：由 `scripts/gen_dev_order.py` 刷新。

## 测试

- `python -m unittest tests.test_skyscraper`：牌组构成、发牌与首抽、建层与百搭、偷牌建层、看门狗/骨头/拆除、小偷/神偷、奶昔与甜甜圈跳过、手牌上限与补牌、洗回弃牌堆、死局结束、立即获胜、确认与 Play Again、公开视图隐私、bot 对局可终局、序列化往返。
- 共享契约：`tests.test_server_hooks`、`tests.test_help_contract`、`tests.test_frontend_style_assets`、`tests.test_game_dev_order`、`tests.test_ai_metadata`、`tests.test_game_updated_at`。
- 前端：`node --check static/games/skyscraper.js`、`node scripts/smoke_load.cjs skyscraper`，以及真实浏览器检查 320 / 390 / 1024 / 1440 宽度与交互。

## UI 验收记录（2026-12-20）

验收方式：无头 Chrome + 原生 CDP 驱动（仓库没有 Playwright），脚本放在 `tmp/`，不属于交付物。

- 检查宽度：320×760、390×844、1024×800、1440×900。每个宽度都检查了未开局的大厅等待状态和开局后轮到自己时的布局；终局面板在 1024 检查。
- 布局探针：四个宽度下 `documentElement.scrollWidth === innerWidth`（无整页横向滚动）、面板无横向溢出、塔楼 / 手牌 / 楼层两两不重叠、没有被裁剪的叶子文本、控制台无错误。
- 交互（1024 鼠标，390 / 320 触摸）：
  - 选牌 → 目标高亮 → 原地蒙版 → Cancel（保留选择）→ 再点目标 → Confirm，动作生效（日志、楼层数、手牌数、弃牌堆变化符合预期）。
  - 无目标牌（神偷 / 甜甜圈小车）点一下出蒙版，Cancel 后选择清除、提示恢复；Confirm 后神偷手牌 −1 +2，甜甜圈让对手获得跳过标记且自己有额外回合，End turn 后立刻又轮到自己。
  - 点提示行取消选择、按 Esc 取消选择。
  - Help（7 个 tab、中英切换、Esc 关闭）、Hint（💡 在 Help 左边、按优先级给理由、中英切换、Esc 关闭）、Explain（`aria-pressed` 切换、逐元素解释、解释时不触发动作、Esc 退出）。
  - tooltip：桌面悬停显示；手机点按显示并在 3 秒后消失；可交互目标不弹浮动提示。
  - Room Control：轮到自己且收起时显示红边，回合结束后恢复；展开时不加红边。
  - 开局配置：配置卡在 Room Control 的 Room 区域，标签与下拉框同行；大厅可见、开局后隐藏；选 4 层后四个宽度开局都是目标 4。
  - 终局：终局面板列出获胜者、结束原因和每位玩家 7 项统计；Confirm 前 Play Again 禁用，Confirm 后可用；Play Again 原地开新局，保留玩家与目标层数。
- 本轮发现并修复：
  1. 手牌特殊牌英文名在窄屏被拆词 → 调整手牌宽度与字号，禁止词内断行。
  2. 点带 tooltip 的元素不会取消已选中的牌 → 改为点牌 / 目标以外任何位置都取消，文案同步。
  3. 无目标牌按 Cancel 后仍处于选中状态且提示显示「没有合法目标」→ Cancel 时直接取消选择。
  4. 蒙版半透明导致底层提示文字透出 → 加深蒙版底色并加背景模糊。
  5. 晚到的 `room:state` 会把玩家在配置卡里选的目标层数重置 → 加 dirty 标记。
  6. 未开局时显示空手牌区和 End turn → 模板默认隐藏手牌区，增加等待提示。
  7. 补上 `requires_confirmed_end_to_reopen`，未终局时禁止从 Room Control 重开。
- 运行的检查：
  - `python3 -m unittest tests.test_skyscraper tests.test_server_hooks tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order tests.test_ai_metadata tests.test_game_updated_at` → 84 tests OK（8 skipped）。
  - `node --check static/games/skyscraper.js`、`node --check static/games/skyscraper_hints.js` → OK。
  - `node scripts/smoke_load.cjs skyscraper` → `LOAD_OK skyscraper`。
  - `git diff --check` → 干净。
- 未检查 / 例外：
  - `tests.test_room_session` 有 1 条与本游戏无关的失败（`test_reopen_moves_players_to_new_room`，该测试用 `gold_rush`，其 `requires_confirmed_end_to_reopen=True` 使未终局房间不能重开）。
  - 仓库没有 Playwright，`tests/game_assets.browser.cjs` 未运行；改用原生 CDP 做真实浏览器检查。
  - 没有多真人同屏实测：终局的多人确认只由后端测试覆盖，浏览器里验证的是单真人 + bot。
  - 桌面宽度下面板高度随内容变化，开局初期不强制撑满视口（随楼层增加自然变高）。
  - Explain 按钮会被共享的 Room Control 逻辑移入房间控制区（应用既有行为）。

