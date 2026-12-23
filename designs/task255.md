# task255 · 冰冷的她醒来之前（Embalming Girl）

## 游戏身份

- 实体桌游：**冷たい彼女が目覚める前に**（BGG 英文名 Embalming Girl，2020，设计师 ゆお（Yuo），插画 うすくち（Usukuchi），发行 こっち屋（Kocchiya））。3–6 人隐藏身份卡牌推理，BGG 社区最佳人数 5 人，单局约 10 分钟。
- 中文名：冰冷的她醒来之前（任务指定译名；BGG 登记的简中版本名为「冰冷的她醒來之前」）。
- BGG：`https://boardgamegeek.com/boardgame/326054/leng-taibi-nu-gamu-jue-meruqian-ni-embalming-girl`，averageweight **1.64**（209 个评分）→ `static/room.js` 的 `GAME_WEIGHT.embalming_girl = 1.64`，并在 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 登记。
  - 取值说明：2026-12-20 用 BGG 官方接口 `https://api.geekdo.com/api/dynamicinfo?objectid=326054&objecttype=thing` 复核：`boardgameweight.averageweight = 1.6364`（11 票）、`usersrated = 209`，四舍五入为 1.64。BGG 页面与 XML API 直连会被 Cloudflare 拦截，`scripts/bgg_weight_scrape.py` 的页面抓取路径跑不通，所以改用这个接口复核。
- 平台登记：`game_id = "embalming_girl"`，name "Embalming Girl"，name_zh "冰冷的她醒来之前"，`min_players = 3`，`max_players = 6`，`turn_mode = "turn"`，无配置项（只用标准规则）。
- 战略 AI 标记：`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS` 已含 `embalming_girl`（专用启发式策略，见「机器人」）。
- 规则来源：RulesPal 的规则书转写（`https://www.rulespal.com/embalming-girl/rulebook`）、BGG 页面上的发行商简介与用户规则摘要、中文评测。官方日文规则书 PDF/JPG 拿不到（BGG 文件页与 XML API 被 Cloudflare 拦截），未逐条比对原版；需要实体规则书确认的条目标 ⚠️。

## 规则摘要（与实体规则对应）

### 牌组（25 张、13 种）

| 牌 | 张数 | MP | 优先级 | 技能 | 作为最后手牌的胜利条件 |
| --- | --- | --- | --- | --- | --- |
| 大小姐 🎀 `lady` | 3 | 1 | 4 | 随机抽另一名玩家的 1 张手牌，再背面给他 1 张（可以给刚抽到的那张） | 没被监禁则胜（与调和成败无关） |
| 图书委员 📚 `library` | 3 | 1 | 4 | 查看调和堆里的全部牌（顺序不变） | 调和成功则胜 |
| 新闻部 📰 `newspaper` | 3 | 1 | 4 | 每名还没结束且手牌多于 1 张的玩家各选 1 张，背面传给左手边的玩家 | 调和成功则胜 |
| 归宅部 🏠 `homecoming` | 3 | 0 | 5 | 把调和堆里的 1 张牌和自己手牌里的 1 张交换 | 前面没有人获胜则胜 |
| 班长 📋 `class_committee` | 2 | 2 | 4 | 选另一名玩家，两人各选 1 张手牌背面交换 | 调和成功则胜 |
| 风纪委员 🛡️ `discipline` | 2 | 1 | 4 | 查看另一名玩家的全部手牌 | 调和成功则胜 |
| 优等生 🎓 `talent` | 2 | 2 | 4 | 其他人闭眼，持有犯人的人吐舌头；发动者得知谁吐了，外星人可以假装 | 调和成功则胜 |
| 保健委员 💉 `health` | 2 | 1 | 4 | 从另一名玩家已正面使用的牌里拿 1 张（不能是保健委员） | 调和成功则胜 |
| 学生会长 🏅 `president` | 1 | 3 | 4 | 无效果；开局持有者是起始玩家，需要公开声明 | 调和成功则胜 |
| 犯人 ⛓️ `criminal` | 1 | 0 | 3 | 不能正面或背面使用，只能被其他能力移动 | 没被监禁则胜 |
| 共犯 🎭 `accomplice` | 1 | 0 | 3 | 把某名玩家面前的 1 张质疑牌移到另一名玩家面前（不能给自己） | 犯人获胜则胜 |
| 外星人 👽 `alien` | 1 | -1 | 1 | 无效果；优等生发动时可以假装成犯人 | 被监禁则胜 |
| 感染者 ☣️ `infected` | 1 | 0 | 2 | 下回合开始时若仍在已使用区，从调和堆拿 1 张加入手牌 | 调和失败则胜 |

### 开局

| 人数 | 牌组 | 手牌 | 目标值 |
| --- | --- | --- | --- |
| 3 | 18 张（大小姐、图书委员、新闻部、归宅部、风纪委员、优等生、共犯各移除 1 张） | 6 | 9 |
| 4 | 24 张（移除 1 张图书委员） | 6 | 8 |
| 5 | 25 张（全部） | 5 | 7 |
| 6 | 24 张（移除 1 张图书委员） | 4 | 6 |

目标值 = 12 − 玩家人数。起始玩家是开局持有学生会长的人（公开）。3 人局的移除清单见「实现取舍」第 1 条。

### 回合

1. 轮到自己时，从手牌选 1 张，以三种方式之一使用：
   - **正面打出**：进入自己的已使用区（公开）并发动技能；
   - **背面放进调和堆**；
   - **背面放到另一名玩家面前**，作为他的质疑牌。
2. 犯人不能以任何方式打出。
3. 手牌降到 1 张的玩家结束行动；所有人都只剩 1 张时本局结束。
4. 需要回应的技能先停在「待回应」状态，回应齐全后才结算并进入下一回合。

### 结算

1. **调和堆**：全部翻开，MP 相加（外星人是 -1），总和达到目标值即调和成功。
2. **质疑牌**：每人面前全部翻开，MP 相加，负分按 0 计。合计最高者被监禁；并列最高则一起监禁；所有人的合计都相同时无人被指控。被监禁的人仍参与胜利判定（外星人正是靠被监禁获胜）。
3. **优先级**：按 1 → 5 依次检查最后一张手牌的胜利条件，第一个有人达成的优先级就是赢家；同一优先级的玩家一起赢。

   | 优先级 | 条件 |
   | --- | --- |
   | 1 | 外星人被监禁 |
   | 2 | 感染者持有且调和失败 |
   | 3 | 犯人没被监禁（犯人赢，共犯跟着赢） |
   | 4 | 调和成功：图书委员、新闻部、班长、风纪委员、优等生、保健委员、学生会长 |
   | 4 | 大小姐没被监禁（与调和成败无关，和上一行的调和阵营同属优先级 4，一起获胜） |
   | 5 | 前面没有人赢：归宅部持有者 |

4. 没有任何优先级达成 → 全员失败（`annihilation`）。

## 实现取舍（⚠️ 表示需要规则书确认）

1. **目标值 = 12 − 人数**、**4/6 人局移除 1 张图书委员**：RulesPal 规则书转写已写明。⚠️ **3 人局移除 7 种各 1 张**：规则书要求「凑成 18 张」却只点名 5 种（优等生、风纪委员、新闻部、归宅部、共犯），实现为凑满 18 张补上大小姐与图书委员，原版清单需实体规则书确认。
2. ⚠️ **质疑合计全部相同时无人被监禁**。BGG 摘要只写 "the player(s) with the highest suspicion are arrested"；规则书转写写明全员相同则无人被指控，原版仍需确认。
3. ⚠️ **质疑合计为负时按 0 计**。规则书转写写明负分按 0 计。
4. ⚠️ **大小姐的胜利条件是「没被监禁」而不是「调和成功」**（仍是优先级 4）。依据是 RulesPal 规则书转写里大小姐条目写的 "Priority 4 — Win if not confined"，以及中文评测「绝大部分的学生必须同时抓住犯人和保证调合的成功」的措辞（学生牌里有例外）。此前实现把大小姐归进调和阵营，现已按规则书改正；原版牌面未能直接核对，需实体规则书确认。
5. **背面牌保密**：被交换、传递或给予的牌对接收者是背面牌，只能背面放进调和堆或当质疑牌。因此背面收到犯人的人会发现它不能打出（可用方式为空）；Help、Explain、Hint 对此明说。
6. **优等生**：发动者看不到自己手里的犯人；明牌持有犯人的人必须吐舌头；外星人可以假装；背面持有犯人（自己不知道）的人可自由选择。
7. **感染者**：打出后下回合开始时，若牌仍在已使用区且调和堆非空，则从堆里拿 1 张；打出后只剩 1 张手牌（已结束）则不触发；牌被保健委员拿走后取消触发。
8. **保健委员**：只能拿目标已正面使用的牌，且不能是保健委员。
9. **新闻部**：只传还没结束且手牌多于 1 张的玩家，接收者是下一个还没结束的玩家（左手边）。
10. **大小姐 / 班长的目标限制**：目标必须还有多于 1 张手牌（班长交换需要双方各出 1 张）；风纪委员可以看已结束玩家的手牌。
11. **终局确认**：按 `DEV_GUIDE.md` 增加 `final_review` 阶段，所有玩家点 Confirm results 后才进入 `game_over` 并出现 Play Again。
12. **Chaos Mode（混乱模式）未实现**：规则书把它列为可选变体，本平台只做标准规则。
13. **保险阀**：`MAX_TURNS = 240`，防止未来规则改动造成无限循环。

## 服务端实现

- `game/embalming_girl.py`：规则、公开视图、机器人（单文件）。
- `game/assets/embalming_girl/cards.json`：13 种牌的张数、MP、优先级、图标、双语名称、技能与胜利条件文本。前端脚本里的牌面引用与它逐项一致（`tests/test_embalming_girl.py::test_js_card_reference_matches_the_asset_file`）。
- 胜利判定：每种牌有显式的胜利规则（`WIN_RULE`：`imprisoned` / `free` / `harmony_succeeds` / `harmony_fails` / `with_criminal` / `nobody_else`）。`_score_game` 按优先级 1–4 逐级收集达成者，优先级 5（归宅部）只在前面无人达成时生效。被监禁的人仍参与判定：外星人靠被监禁获胜，大小姐靠没被监禁获胜，共犯即使被监禁也随犯人获胜，调和阵营被监禁也不影响。
- 状态：`turn_order`、`players[pid]{hand, used, finished, notes}`、`cards[id]{kind, concealed}`、`harmony[]`、`suspicion[pid][]`、`infected{}`、`pending`、`phase`（`play` / `final_review` / `game_over`）、`ready`、`result`、`revision`。
- 动作协议（`ACTION_SCHEMA`，`additionalProperties: false`）：
  - `play` {card, mode ∈ `skill|embalm|suspect`, target?}
  - `respond` {pending ∈ 8 种, card?, pile_index?, used_card?, source?, source_index?, destination?, pretend?}
  - `confirm`（仅 `final_review`）
  - 所有动作都带 `revision`；`confirm` 接受 `review_revision <= revision <= revision`，其余动作必须与当前 `revision` 相等。
- 待回应类型（8 种）：`class_swap`、`lady_give`、`newspaper_pass`、`homecoming_swap`、`infected_take`、`health_take`、`accomplice_move`、`talent_response`。
- 隐私：
  - `get_public_view` 只给可见信息：他人手牌只有张数；调和堆与质疑牌只对自己放且当时是明牌的那些显示种类；自己收到的背面牌 `kind = None`；`result` 只在 `final_review` / `game_over` 给出。
  - `_public_action` 把广播出去的动作裁剪到 `type/mode/target/source/destination/pending`，不含牌面。
- `SERVER_HOOKS`：`bot_action_visibility=_public_action`、`active_game_guard="unfinished"`、`blocks_save_download=True`、`blocks_room_load=True`（隐藏信息不做存档/读档）、`restore_for_reconnect=True`、`requires_confirmed_end_to_reopen=True`、`notify_confirmed_end=True`。`app.py` 没有按 game_id 分支。
- 序列化：`serialize` / `deserialize` 走 `copy.deepcopy`；`apply_action` 先校验 schema 与 `revision`，出错即返回错误信息。

## 前端实现

- `static/games/embalming_girl.html`：`embalmingGirlHeaderActions`（💡 Hint、Help、Explain）与 `embalmingGirlPanel` 模板片段。
- `static/games/embalming_girl.css`：本游戏样式；资源版本号登记在 `static/game_assets.js`，加载器版本在 `static/index.html`。
- `static/games/embalming_girl_hints.js`：`window.embalmingGirlHintTools.build(view, context, lang)`，只用可见信息给建议。
- `static/games/embalming_girl.js`：主逻辑；全局入口 `window.renderEmbalmingGirlGameState`、`window.showEmbalmingGirlHeaderActions`、`window.embalmingGirlDebug`（验收用只读快照）。
- 接线：`static/game_assets.js` 清单、`static/index.html` 两个挂点、`static/app.js` 的 `renderGameState` 分支、`static/room.js` 的 `GAME_WEIGHT`。
- 布局（自上而下）：状态条（轮次、目标值、调和堆张数、状态提示）→ 调和堆 → 玩家区（手牌张数、已使用牌、质疑牌背面）→ 决策托盘（待回应）→ 自己的手牌与用法面板 → 终局结算 → History 折叠区。牌面分三段：上方 MP 与优先级、中间图标、下方名称与胜利条件。
- 卡面文字：胜利条件在卡面上用精简标签（`WIN_SHORT`，如「未被监禁即胜」 / "Win if not imprisoned"），完整句子放在 tooltip、Explain 与 Help；卡名、胜利标签与玩家名都允许两行换行，不做省略号截断。
- 交互：
  - 点手牌选用法（Embalm / Suspect + 目标 / Use skill），点空白或按 Esc 取消选择，没有 Clear Selection 按钮。
  - 托盘内选牌、选目标后点 Confirm；优等生回应是「吐舌头 / 不吐舌头」两个按钮。
  - 轮到自己时给折叠的 Room Control Dock 加红框（`body.eg-needs-action`）。
  - 卡牌 tooltip 在滚动或视口缩放时隐藏，不重新定位。
- Help：共享 `window.obgCreateHelp`，双语，内容是三步结算、牌表与优先级表；优先级 4 一行同时写明「调和成功」与「大小姐没被监禁」两个条件。
- Explain：共享 `window.obgCreateExplain`，点具体元素给说明，Esc 退出；Explain 激活时点按钮只解释、不发动作。
- Hint：共享 `window.obgCreateHint`，💡 放在 Help 左边，结合局势给 1–3 条带理由的建议，双语。
- 终局结算面板：调和堆明细与总和/目标值、质疑牌与监禁表、每人最后手牌与各自的胜利条件、优先级 1–5 阶梯（高亮决定级）、确认进度；全员确认后才出现 Play Again。表格在小屏（≤650px）允许表头与卡牌筹码换行，英文下 320px 也不溢出。

## 机器人（简单策略，随本文档记录）

- 只读 `get_public_view` 的可见信息，不看隐藏牌。
- **立场**：按手牌可见种类加权（`ROLE_WEIGHT`）得到 `wants_harmony ∈ {-1, 0, 1}`。大小姐权重 0.4（对调和成败中立），`_keep_value` 给大小姐 1.5 的高保留价值，因为只要没被监禁就能在优先级 4 获胜。
- **出牌**：对每张可打的牌分别给「入堆 / 质疑每个目标 / 发动技能（每个目标）」打分，减去保留价值（`_keep_value`），加 ±0.15 随机微扰后取最大：
  - 入堆：想调和时偏好高 MP，调和堆还差分时加分；想破坏时偏好低 MP。
  - 质疑：偏高 MP；持有外星人时更愿意把质疑牌堆到同一人面前（争取被监禁）。
  - 技能：按种类基础分（`SKILL_VALUE`），前提不满足时降为负（调和堆为空、目标不合法、参与者不足、已发动过优等生、手牌不足 3 张时出感染者等）。
- **回应**：
  - 换牌 / 给牌 / 传牌：给保留价值最低的牌；归宅部交换时调和阵营会把犯人塞进调和堆。
  - 选调和堆的牌（归宅部、感染者触发）：按已知信息选对自己最有利的下标。
  - 保健委员：优先拿感染者，其次按立场估值。
  - 共犯：把质疑牌从最多的人移给最少的人。
  - 优等生：外星人以 50% 概率假装吐舌头。
- **兜底**：`_bot_fallback` 给出一个必合法的动作；`bot_move` 先在深拷贝上试跑评分动作，被拒则用兜底。
- 终局自动 `confirm`。

## 测试与验收

- 后端：`tests/test_embalming_girl.py`（57 项）：牌组与开局、三种用法、8 种待回应类型、各胜负分支（含大小姐「没被监禁则胜」的四个分支与 `WIN_RULE` 覆盖检查）、终局确认流程、视图隐私、序列化、3–6 人机器人整局、前后端牌数据一致性与卡面精简标签覆盖检查。
- 接线：`tests.test_server_hooks`、`tests.test_frontend_style_assets`、`tests.test_help_contract`、`tests.test_hint_contract`、`tests.test_game_tags`、`tests.test_game_dev_order`、`tests.test_game_updated_at`、`tests.test_ai_metadata`。
- 前端：`node --check` 与 `node scripts/smoke_load.cjs`（`embalming_girl`、`embalming_girl_hints`）。
- 浏览器验收（Chrome headless，3/4/6 人局，320 / 390 / 1024 / 1440px）：无整页横向滚动、溢出、区块重叠与文本裁切；选牌与取消、tooltip、Help / Hint / Explain、托盘、终局结算与确认后 Play Again。
- 定向探针（脚本都在 `tmp/embalming_girl/`，不进补丁）：
  - 新规则文案：服务端 `card_types.lady.win`、Help 中英双语优先级 4 与牌表、注入式 `final_review`（调和失败 + 大小姐未被监禁）在中英文下都判大小姐为优先级 4 赢家；对局与结算阶段在中英文 × 320 / 390 / 1024 / 1440px 共 16 个条目无溢出、无裁切。
  - tooltip：视口从 1024px 缩到 320px 后 tooltip 立即隐藏，重新显示时被夹在视口内。
  - 托盘：`health_take`、`talent_response` 在整局里不易自然出现，验收时在真实对局页面注入 pending 检查渲染、按钮可用性与发出的动作（注入式，不是自然触发）；其余 6 种托盘在各次整局验收中自然出现过。
- 未运行：`tests/game_assets.browser.cjs`（本机没有全局 Playwright）。

## 待确认

- ⚠️ 官方日文规则书未逐条比对，见「实现取舍」第 1–4 条；其中 3 人局移除清单与大小姐胜利条件最需要实体规则书确认。
- BGG 权重 1.64 已用 `api.geekdo.com` 接口复核（1.6364，11 票）；`scripts/bgg_weight_scrape.py` 的页面抓取路径仍会被 Cloudflare 拦截。
