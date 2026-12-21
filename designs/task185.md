# Task 185: Help / Explain 全量整改计划

## 1. 背景

`DEV_GUIDE.md` 要求所有游戏支持 Help 与 Explain，并严格遵守 `designs/task40.md`。现状是 118 个已注册游戏中，Help 的实现质量差异极大：少数游戏（lost_code、terra_nova、project_l）达到甚至超过规范，绝大多数只做到"有个弹窗"，还有 16 个完全没有 Help 入口。

本任务以 task40 的六条 Help 要求为验收基线，定义统一实现，并按批次推进修复。

## 2. 验收基线（task40.md 的六条 Help 要求）

| 编号 | 要求 |
| --- | --- |
| R1 | 支持中文和英文，可通过顶层的按钮切换 |
| R2 | 严格禁止用分号串联碎短句，要说前后贯通的句子 |
| R3 | 先讲基本规则便于快速上手，再讲进阶规则；基本规则各用一句话讲明：靠比什么赢、每回合到底能做什么、玩这个游戏的重点 |
| R4 | 游戏中使用的图标 / emoji，在讲解中必须括弧在其名字后面，如 `Gold(💰)` |
| R5 | 机制复杂的卡牌 / 效果 / 奖励等，应有专门章节讲解 |
| R6 | 玩法讲解较长时，顶部引入 tab 方便切换章节 |

Explain 部分（task40.md 另有规定）同样纳入整改：
- 有解释的按钮：虚线高亮 + 问号光标，点击显示说明。
- 无解释的按钮：外观与光标不变，点击不触发原功能。
- 已 disabled 的按钮：仍可点击查看解释（需 `pointerdown` + 坐标检测）。
- 退出：点击有解释的按钮后自动退出，或按 ESC。

## 3. 现状审计（2026-11-08）

统计口径：`static/game_assets.js` 中已注册的 118 个有 JS 的游戏。审计脚本见 `tmp/audit_req.py`。

| 编号 | 要求 | 达标 | 缺失 | 缺失率 |
| --- | --- | --- | --- | --- |
| R1 | 中英文切换 | 2 | 116 | 98% |
| R2 | 无分号串联碎短句 | 52 | 66 | 56% |
| R3 | 基本规则三句齐全 | 1 | 117 | 99% |
| R4 | emoji 括弧命名 | 63 | 55 | 47% |
| R5 | 复杂机制专门章节 | 12 | 106 | 90% |
| R6 | 章节 tab | 2 | 116 | 98% |
| — | Help 入口 | 102 | 16 | 14% |
| — | Explain 模式 | 105 | 13 | 11% |

### 3.1 结论

R1 / R3 / R6 是**全局性缺失**（缺失率 98%–99%），不是个别游戏的问题。R2 / R4 / R5 是**文案层缺失**，随重写文案一并解决。

因此整改策略是：先用共享模块把 R1 / R6 一次性做对，再通过重写文案解决 R2 / R3 / R4 / R5。

### 3.2 分层

按 Help 现状把 118 个游戏分为四层：

| 层 | 定义 | 数量 |
| --- | --- | --- |
| T1 | 完全没有 Help 入口 | 16 |
| T2 | Help 极薄（<600 字符） | 14 |
| T3 | Help 中等（600–3000 字符） | 66 |
| T4 | Help 大型（>=3000 字符） | 22 |

各层缺失情况：

| 层 | R1 双语 | R2 分号 | R3 基本三句 | R4 emoji | R5 专章 | R6 tab |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | 16 | 3 | 16 | 14 | 15 | 16 |
| T2 | 14 | 0 | 14 | 14 | 14 | 14 |
| T3 | 66 | 43 | 66 | 24 | 57 | 66 |
| T4 | 20 | 20 | 21 | 3 | 20 | 20 |

### 3.3 名单

**T1 完全无 Help（16）**
`aidixit`、`blitz_sketch`、`cabo`、`castles_of_burgundy`、`coyote`、`cyber_pictures`、`draw_guess`、`dune_imperium`、`flip7`、`halli_galli`、`hive`、`impression_flower`、`kobayakawa`、`perfect_mismatch`、`skull`、`splendor`

**T2 极薄（14）**
`bomb_busters`、`carcassonne`、`cat_in_box`、`compress`、`decrypto`、`emerald_skulls`、`guandan`、`isle_of_skye`、`nine_upper`、`poison`、`splendor_pokemon`、`tacta`、`turing_machine`、`wriggle_roulette`

**T3 中等（66）**
`a_feast_for_odin`、`abraca_what`、`acquire`、`age_of_war`、`ark_nova`、`azul`、`blokus`、`bohnanza_dice`、`catan_starfarers`、`celestia`、`century_spice_road`、`challengers`、`chromino`、`citadels`、`cryptid`、`dare_words`、`davinci_code`、`deception`、`dumb_questions`、`eternal_decks`、`exploding_kittens`、`fake_artist`、`fang_niao`、`felix`、`gizmos`、`gold_rush`、`grand_austria_hotel`、`hanabi`、`high_society`、`hot_streak`、`in_a_grove`、`incan_gold`、`istanbul`、`kronologic`、`love_letter`、`mall_of_horror`、`maskmen`、`moshimo_yusha`、`natsumemo`、`no_thanks`、`orloj`、`patchwork`、`point_salad`、`pokemon_adventure`、`ponzi_scheme`、`power_grid`、`ra`、`rebel_princess`、`red_doors`、`sagrada`、`scout`、`semantic_guess`、`six_nimmt`、`skull_king`、`startups`、`subtext`、`tagiron`、`texas_holdem`、`the_mind`、`things_in_rings`、`ticket_to_ride`、`tucano`、`wandering_towers`、`wavelength`、`witchs_brew`、`word_decode`

**T4 大型（22）**
`boomerang_australia`、`cheaty_mages`、`colt_express`、`criminal_dance`、`dice_throne`、`dnd_starter_set`、`for_sale`、`forest_shuffle`、`gaia_project`、`gloomhaven`、`las_vegas`、`lost_code`、`manila`、`mind_the_lines`、`night_of_the_ninja`、`project_l`、`spirit_island`、`take_time`、`terra_nova`、`the_crew`、`word_sync`、`yahtzee`

### 3.4 参考实现

- `static/games/project_l.js`：task40.md 指定的参考实现，Explain 三类行为完整。
- `static/games/terra_nova.js`：章节 tab 实现（R6）。
- `static/games/lost_code.js`：中英文切换实现（R1）。
- `static/games/hanabi.js`：emoji 括弧命名规范（R4），如 `Red (🔴)`、`Score (⭐)`。

## 4. 统一实现约定

### 4.1 共享模块 `static/games/shared_help.js`（样式并入 `static/style.css`）

**`obgCreateHelp(config)`**

`config` 结构：
```js
{
  gameId: "hanabi",
  title: { zh: "花火", en: "Hanabi" },
  basic: {
    win: { zh: "完成游戏目标获胜。", en: "Complete the game goal to win." },
    turn: { zh: "轮到你时执行一个合法行动。", en: "Take a legal action on your turn." },
    key: { zh: "根据公开信息规划行动。", en: "Plan using the public information." }
  },
  tabs: true,
  sections: [
    { id: "cards", label: { zh: "卡牌", en: "Cards" }, html: { zh: "<p>卡牌规则。</p>", en: "<p>Card rules.</p>" } }
  ]
}
```

行为：
- 顶部渲染语言切换按钮（R1），状态存 `localStorage`，默认中文。
- 包含基本规则在内的章节数 >= 3 时自动渲染 tab（R6）；`tabs: true` 可以让较少的章节也显示 tab。
- 「基本规则」章节固定在最前，渲染 R3 的三句。
- 标题、中／英／Close 单行排列，章节栏不随正文滚动。仅正文滚动，切换章节归零正文滚动位置，关闭后返回入口焦点，Esc 关闭。

**`obgCreateExplain(config)`**

`config` 含 `explanations`（选择器 -> 说明）与 `bypass`（Help / Explain / 关闭按钮）。

行为严格按 task40：
- 进入模式时给命中元素加 `has-explanation` class，**仅该 class** 设 `cursor: help` 与虚线框。
- 捕获阶段（`addEventListener(..., true)`）拦截 click，使无解释元素不触发原功能。
- `pointerdown` + `getBoundingClientRect` 坐标检测，使 disabled 元素仍可解释。
- 点击有解释元素后自动退出；Esc 退出。

### 4.2 文案约定

- **R2**：禁止 `；` / `;` 串联碎短句。一句话一个意思，用句号断开。
- **R3**：每种语言都必须有三句：赢的条件、回合行动、重点。缺一不可。
- **R4**：所有图标写作 `名称(emoji)`，emoji 紧跟名称后的括号内。
- **R5**：卡牌 / 效果 / 奖励复杂时，独立成一个 section。
- **R6**：sections 数量 >= 3 时自动出 tab，由共享模块保证。
- 中英文两套文案都必须完整，不允许英文留空或只写标题。

## 5. 逐批修复计划

### 第 0 批：地基

**目标**：把 R1 / R6 一次性做对，后续批次只需提供文案。

- 新增 `static/games/shared_help.js`，实现 4.1 两个工厂。
- 在 `static/game_assets.js` 注册为所有游戏的公共前置脚本。
- 新增 `tests/test_help_contract.py`，静态校验每个注册游戏：
  - 声明了 Help / Explain 配置。
  - `basic` 三句齐全（中英各三句）。
  - 双语 sections 无空缺。
  - Help 文案无分号串联。
  - 出现的 emoji 均有括弧命名。
- 试点：先在 `hanabi`、`love_letter`、`skull` 三个游戏上接入验证，确认无回归后再全量迁移。

**验收**：`python -m unittest tests.test_help_contract` 通过；`tests/game_assets.browser.cjs` 通过。

**状态：已完成。**

- `static/games/shared_help.js` 提供 `obgCreateHelp` / `obgCreateExplain`。
- 样式并入 `static/style.css`（项目约定首页只允许一个 `coreStyles` link，不能直接 link `games/*.css`）。
- `tests/test_help_contract.py` 覆盖 R1 / R2 / R3 / R4 / R6 与 Explain 键覆盖，共 11 项。
- `tests/shared_help.browser.cjs` 做浏览器验收（本机需 `PLAYWRIGHT_MODULE`）。
- 试点 `skull` 已完成并通过真机验证：双语切换、4 个 tab、基本三句、Explain 三类行为、Esc 退出、320px 无横向溢出。
- 接入指南见 `designs/help_explain_guide.md`。

### 第 1 批：T1 补齐 13 个完全缺失的游戏

审计修正：`castles_of_burgundy`、`dune_imperium`、`hive` 实际已有 Help（按钮 ID 命名不同导致早期误判），不在本批。

本批名单：`aidixit`、`blitz_sketch`、`cabo`、`coyote`、`cyber_pictures`、`draw_guess`、`flip7`、`halli_galli`、`impression_flower`、`kobayakawa`、`perfect_mismatch`、`skull`、`splendor`

- 从零接入 `obgCreateHelp` / `obgCreateExplain`。
- 六条要求全部满足。
- 缺口最大、收益最直接，优先做。
- 批量验收脚本：`tmp/verify_t1.py`。

### 第 2 批：迁移 13 个轻量旧实现

原计划按"Help 文案长度"分层，实测发现静态审计无法可靠衡量旧实现（文案散在函数、模板与数据文件里）。
改用 **Help 实现代码量** 作为迁移复杂度代理，取最小的一批先做。

本批名单：`eternal_decks`、`ponzi_scheme`、`chromino`、`take_time`、`hive`、`dare_words`、`skull_king`、`moshimo_yusha`、`the_mind`、`incan_gold`、`word_sync`、`natsumemo`、`dune_imperium`

- 这些游戏都已有自己的 Help/Explain，属于**迁移**而非新建，风险点是删除旧实现时不能破坏 tooltip 与游戏逻辑。
- 其中 `eternal_decks`、`ponzi_scheme`、`chromino`、`take_time` 的 Help 按钮在 `static/index.html` 而非各自模板，迁移时只读 id，不改 index.html。
- 迁移指南见 `designs/help_migration_guide.md`。
- 批量验收脚本：`tmp/verify_batch2.py`。

**进度：13 个中完成 10 个。**

已完成并通过浏览器验证：`eternal_decks`、`ponzi_scheme`、`hive`、`dare_words`、`skull_king`、`moshimo_yusha`、`the_mind`、`incan_gold`、`word_sync`、`natsumemo`

未完成：`chromino`、`take_time`、`dune_imperium`（委派任务因计算预算耗尽中断，文件保持原状未损坏，下次继续）

### 迁移过程中发现并修复的地基缺陷

共享模块的 Explain 最初在 `pointerdown` 就立即触发，**移动端滚动会误开解释**，违反 DEV_GUIDE
「必须区分为了滚动的触碰，以及一个具有明显意图的点击动作」。已改为按下记录、抬起时校验移动距离
（容差 10px），并补了回归测试。修复后 13 个已迁移游戏全部复验通过。

**暂不迁移**：`no_thanks`。它的现有实现已包含完整手势识别、tooltip 与结构化 Explain，质量达标，
迁移收益低于风险。仅缺 R1/R3/R6，留待后续单独评估。其 Explain 文案可作为其他游戏文案质量的参照。

### 第 3 批：迁移其余旧实现

剩余约 91 个仍是旧实现的游戏，全部缺 R1 / R3 / R6，必须迁移到共享模块才能解决。
按 Help 实现代码量从小到大继续推进。

- 接入共享模块，保留可用文案，补双语与 tab。
- R2 缺失 43 个、R4 缺失 24 个、R5 缺失 57 个，逐个修文案。
- 按字母序切分，便于分工与进度跟踪。

### 第 4 批：T4 迁移 22 个大型 Help

`boomerang_australia`、`cheaty_mages`、`colt_express`、`criminal_dance`、`dice_throne`、`dnd_starter_set`、`for_sale`、`forest_shuffle`、`gaia_project`、`gloomhaven`、`las_vegas`、`lost_code`、`manila`、`mind_the_lines`、`night_of_the_ninja`、`project_l`、`spirit_island`、`take_time`、`terra_nova`、`the_crew`、`word_sync`、`yahtzee`

- 这批文案量大（ark_nova 5.5 万字符、terra_nova 5 万字符），**只做模块接入 + 补 R3 三句 + R6 tab**。
- R4 在这批基本已达标（仅 3 个缺失）。
- 长文不强制全量英译，英文可先给结构化摘要，但 R3 三句必须双语齐全。

### 第 5 批：Explain 行为一致性专项

对全部 118 个游戏逐个核对 task40 的四类行为（虚线高亮、无解释拦截、disabled 可解释、Esc 退出）。

### 第 6 批：终验

- 桌面端 1024 / 1440，手机端 320 / 390。
- Help 弹窗在 320px 下不横向滚动；tab 可横向滚动。
- 语言切换状态刷新后保持。
- 按 `DEV_GUIDE.md` 的 UI Acceptance Gate 记录检查项。

## 6. 测试与验收

每批改动后运行：

```bash
python -m unittest tests.test_help_contract
```

涉及全局加载器改动时追加：

```bash
python -m unittest tests.test_frontend_script_names tests.test_frontend_style_assets
```

资源版本号：修改 `static/game_assets.js` 对应条目的 `?v=`，以及 `static/index.html` 的加载器版本。

审计脚本：`tmp/audit_req.py`（六条要求逐条检查）、`tmp/tier.py`（分层）。

## 7. 风险

- **共享模块影响全部 118 个游戏**：第 0 批必须先在 3 个游戏试点，验证无回归再全量迁移。
- **长文案双语化成本高**：ark_nova / terra_nova / kronologic 等，第 4 批只接入不强制全译。
- **R3 文案需要游戏规则知识**：三句话必须准确，建议对照 `designs/` 下对应游戏的 taskxxx.md 撰写。
- **工作区已有大量未提交改动**：动手前先理清 `git status`，避免与既有改动冲突。

## 2026-11-30 四款短游戏的紧凑 Help

### 范围与设计

- 适用海盐折纸（`sea_salt_paper`）、政变（`coup`）、遥远之地（`faraway`）、多米诺王国（`kingdomino`）。四款配置显式设置 `compact: true`，其他游戏默认行为不变。
- 中、英、Close 放在顶层标题栏右侧，不换行。实测头栏为 39px，按钮至少 30px 高；标题在空间不足时省略，不挤走控制按钮。
- 独立按需样式 `static/games/compact_help.css` 只作用于 `.obg-help-compact`。对话框采用纵向 flex，头栏与页签不收缩，仅 `.obg-help-body` 滚动，正文手机字号仍为 15px。
- 页签最小 28px 高，390／1024／1440px 为一行 39px，320px 海盐英文两行 71px，其余不超过 76px。多页签仍可在独立页签条内滚动，不扩大正文滚动范围。
- 切换页签仅替换正文，保留页签条位置和激活状态，并将新正文滚到顶部。语言切换保留当前章节。Close 始终使用英文，Escape 保持原生关闭。
- 不移动规则文本到主板，不改 Explain。海盐主板手机压缩的范围与验收见 `designs/task208.md`。

### 文件与验收

- 实现：`static/games/shared_help.js`、`static/games/compact_help.css`、`static/games/sea_salt_paper.js`、`static/games/coup.js`、`static/games/faraway.js`、`static/games/kingdomino.js`。
- 集成：`static/game_assets.js` 注册四款共用的独立 CSS 并更新游戏脚本版本，`static/index.html` 更新 manifest 与共享 Help 版本；未修改公共 CSS。
- 测试与文档：`tests/short_games_help.browser.cjs`、`tests/sea_salt_paper.browser.cjs`、本文件、`designs/task208.md`。
- Chrome 320×568、390×844、1024×768、1440×900 验证四款全部中英章节：头栏控制靠右同行、紧凑高度、标题不挤占按钮、无页面横向滚动、正文独立滚动时头栏与页签坐标不变、切换章节从正文顶部阅读、Close／Escape。长正文压力测试只向测试 DOM 临时增加内容，未改游戏文案。
- 四款四宽度截图目视复核通过，截图与尺寸记录在忽略目录 `tmp/short-games-help/`。无浏览器脚本异常。
- `tests/short_games_help.browser.cjs`、`tests/sea_salt_paper.browser.cjs`、既有 `tests/shared_help.browser.cjs`（35／35）、`python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`（13 项）、相关 JS 语法、四游戏 stub smoke 与 `git diff --check` 通过。非 compact 共享 Help 的原有手机大按钮和 Explain 行为保持回归通过。
- 既有 `tests/game_assets.browser.cjs:50` 白名单失败仍存在，其只允许 `shared.js` 而首页原本还加载 `shared_help.js`、`shared_effects.js`。未修无关测试，故不宣称 DEV_GUIDE 全部验收或全仓测试通过；本次四款的实际按需加载已由专门浏览器回归验证。
- 本次布局与交互检查遵循 `DEV_GUIDE.md`／`designs/task40.md`，但实体 iOS／Android、Safari、Windows 字体和辅助技术未实测。未重跑无关游戏的完整对局或游戏规则测试。
- 本次未暂存 diff 的 `git diff --check` 通过。另行检查现有暂存区发现四款游戏的规则测试文件各有既有 EOF 空行警告，本次不改动这些规则测试或其暂存状态。

## 2026-11-30 多米诺王国双人行动顺序可视化

### 问题与范围

- 双人每人两枚国王，对应同一轮两次“放一块、预订下一轮一块”的行动。旧界面只突出 NEXT DRAFT，本轮已预订板块仅显示成文字编号，玩家容易把本轮待放与下轮预订混淆，误以为预订两块却只放一块。
- 本次只调整多米诺王国的展示与帮助，不修改 `game/kingdomino.py`、板块数量、排序、计分、合法动作或轮末全员确认。未找到现有独立游戏设计文档，沿用已记录该游戏 Help 的本文件，不另建一份改动文档。

### 界面与交互

- THIS ROUND · PLACE IN ORDER 展示本轮全部板块的实际两格地形、编号、归属与升序队列。当前行动加边框和 Place now，已放标 Placed，未到标 Waiting，无法放置而丢弃的标 Discarded。当前玩家放完进入预订阶段时，本块仍留在队列内，显示 Placed · reserve，不冒充尚未放置。
- RESERVE FOR ROUND N 单独展示下一轮预订，只在这一排允许 Reserve，预订后显示 Reserved 和归属。开局明确预订 Round 1，最后一轮明确没有下一轮预订，结算时本轮不再保留虚假的当前高亮。
- 顶部显示当前玩家的 King 1 of 2／King 2 of 2 与“Place #编号 → Reserve for round N”两步进度。三四人不显示双国王标记。
- 个人进度明确以 You 标识，分别显示本轮已放 `1/2 placed · 1 left` 与下一轮 `1/2 reserved`，弃置单独计数，不把弃置计成已放。换轮时归零并更新轮号，旁观者不伪造个人进度。
- 手机放置阶段让本轮队列紧邻棋盘，下一轮预订区排在棋盘之后。预订阶段改为队列、可选预订、棋盘，减少为了当前决策跨屏来回查找。桌面保持棋盘为主、两排板块在右侧；没有增加外层框。
- 全名带颜色标记，空间不足使用前缀省略，桌面悬停／手机点击可看全名与状态，手机提示 3 秒关闭。保留原地 Reserve／Cancel、Escape、滑动不误选、选择不跳页、放置与旋转。新信息均支持 Explain。
- Help 新增中英双语 Two kings 页签，用 `#3 → #32 → #36 → #40` 示例解释两位玩家行动穿插，说明开局、末轮和弃置。保留紧凑中／英／Close 顶栏和固定页签。

### 文件与验收

- 修改：`static/games/kingdomino.js`、`static/games/kingdomino.css`、`static/game_assets.js`、`static/index.html`、新增 `tests/kingdomino.browser.cjs`、本文件。游戏 JS 升至 v3、CSS 升至 v2；首页 manifest 版本在本次及并行改动后为 v365。其他并行游戏代码、资源注册与暂存状态保持原样。
- Chrome 320／390／1024／1440px 验证开局、第一次放置、第一次预订、等待另一枚国王、第二次放置、轮末、换轮、弃置、末轮、旁观与三四人局。自动检查横向滚动、溢出、相邻元素重叠、Help／Reconnect 同行，以及手机当前决策区的顺序。
- 目视复核四宽截图及 320px 原地 Reserve／Cancel。截图位于忽略目录 `tmp/kingdomino-ui/`。手机完整 9×9 候选棋盘及相关内容自然纵向展开，不把主棋盘放入内部小滚动区，不声称手机整局一屏。
- 真实双浏览器房间完成双人首轮：开局各预订两块，按编号各放两块，双方本轮显示 `2/2 placed · 0 left`、下轮 `2/2 reserved`，刷新重连后保持。后端真实公共状态快照验证 #3／#40 的穿插顺序、换轮计数归零、弃置单列与最后一轮无预订。
- `tests/kingdomino.browser.cjs` 通过，另覆盖原地确认／取消、Escape、滑动不误选、选预订不跳页、放置预览／旋转、全名轻提示、Explain 和双语 Help。无浏览器脚本异常。
- `tests/short_games_help.browser.cjs` 四款四宽度通过；`python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract` 13 项通过；相关 JS 语法、Kingdomino stub smoke 与 `git diff --check` 通过。本次 UI-only，不重跑规则或全仓逻辑测试。
- 通用 `tests/game_assets.browser.cjs:50` 仍被既有脚本白名单阻断：期望只有 `shared.js`，首页原本还包含 `shared_help.js`／`shared_effects.js`。未修无关断言；本次真实懒加载与重连由专用浏览器回归覆盖。
- 按 DEV_GUIDE 完成本次涉及的布局与交互检查，但通用资源测试仍有上述既有失败，实体 iOS／Android、Safari、Windows 字体与辅助技术未实测，不能宣称全项验收或全平台验证通过。自然纵向滚动、长名字省略并可查全名为保留的移动布局处理。

## 2026-12-02 多米诺王国摆放反馈、轮末弹框与手机紧凑布局

### 摆放排查

- 核对 `game/kingdomino.py` 的 `can_place` 与公共状态 `placements`，本次未发现需要修改的规则错误，也未放宽服务器合法性校验。王国连同城堡的整体跨度不得超过 5×5，但城堡不必居中。至少一半沿边接城堡或已有同类地形即可，对角相接不算，另一半不必同时匹配。
- 原界面只突出当前朝向的第一半起点，其他朝向合法的位置没有提示；红色预览没有原因，且会覆盖原有地形，看不出占位。这些反馈让合法目标看似不可放，也让实际无效位置难以判断。
- 圆点改为服务器给出的全部合法第一半起点。点选时优先保留当前朝向，否则自动采用该起点的可放朝向，不发送动作；仍须 Place domino 确认。预览标出两半的 1／2，无效占位不再遮掉城堡或已有地形。
- 棋盘下方实时显示 Ready to place 与当前跨度，或具体说明 Occupied square、超过 5×5、No edge match。已禁用的 Place 支持 Explain 查看同一原因。超过现有王国五格跨度的格子用斜纹区分。
- 保留上下左右、Cancel、Escape 与空白取消。旋转在棋盘内以板块几何中心动画，再吸附格线；去掉棋盘下方占用高度的独立大号旋转样片。四次旋转回到原位置，两半地形不会交换错位。
- 中英 Placement 帮助同步说明圆点、自动选向、两半编号、斜纹、跨度、对角和无效原因。

### 轮末与手机界面

- 每轮结束自动弹出结算，Next Round 固定在弹框底部，得分明细独立滚动，不再要求到主页面底部找按钮，也不再二次确认。末局使用相同结构展示 Confirm final scores。
- View board 或 Escape 临时收起弹框，页首 Review results 可重开；同一轮后续状态更新不打断查看棋盘。按房间、查看者、轮次及阶段识别新结算，切房或进入下一轮会关闭旧弹框。旁观者不能确认，已确认者显示禁用 Waiting for table…；保持原有全员确认门槛。
- 手机缩小标题、状态、队列、板块、页签的间距与高度，四张预订维持一排，包括 320px。Cancel 与实时反馈同行，移动／旋转／Place 同行。分数和全名在地图选择中可见，详细 Players 与日志默认折叠。
- 保留完整 9×9 候选网格以免遗漏向任意方向扩展的合法目标；不强行固定成以城堡为中心的 5×5，也不把主棋盘放进狭窄内部滚动区。整页自然纵向滚动是保留项，不承诺所有手机一屏放下全部内容。
- 玩家地图按钮有明确两态：选中为深绿底、白字、勾号，未选为浅底、彩色身份标记；每个按钮显示分数，长名省略，当前地图 caption 展示完整名字，辅助名称包含全名和分数。切换地图保留本地预览，对手地图只读。

### 文件与验收

- 修改 `static/games/kingdomino.js`、`static/games/kingdomino.css`、`static/games/kingdomino.html`、`static/game_assets.js`、`static/index.html`、既有未跟踪文件 `tests/kingdomino.browser.cjs` 和本文件。Kingdomino JS／CSS／markup 升为 v4／v3／v2，首页 manifest 升至 v370。未修改后端规则、公共 CSS 或其他游戏已有改动。
- Chrome 触摸上下文检查 320、390px，桌面检查 1024、1440px；自动检查整页横向滚动、内容溢出、相邻队列／预订／进度／地图页签／控制按钮重叠以及 Help／Reconnect 同行。人工复核四档棋盘和结算截图、手机合法／无效预览与 320×568 长结算。截图位于忽略目录 `tmp/kingdomino-ui/`。
- `tests/kingdomino.browser.cjs` 通过：真实两浏览器开局、双国王首轮、刷新重连、弹框 Next Round、仅一人确认不换轮、全员确认后自动关闭并换轮；状态快照覆盖开局、两次放置／预订、弃置、末轮、末局确认、旁观和三四人局。
- 专项回归覆盖其他朝向的合法起点自动选向、只需第二半匹配、同类邻接而不接城堡、占位不遮原格、5×5 跨度与偏置城堡、无边匹配、禁用 Place 的 Explain、几何中心四次旋转、地图选中样式与只读状态、Cancel／Escape、触摸滑动不误选、预订不跳页、轻提示和双语 Help。弹框覆盖自动打开、View board／Escape／重开、同轮更新不强制重开、旁观者无确认、最终结果，以及 320×568 下明细滚动而底部确认固定可见。
- `tests/short_games_help.browser.cjs` 四款四宽 Help 回归通过；`python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract` 13 项通过；Kingdomino JS／浏览器测试语法、stub smoke、`git diff --check` 通过。UI-only，不重跑全仓或后端规则测试。
- DEV_GUIDE 本次范围的布局与交互门槛检查通过。未实测实体 iOS／Android、Safari、Windows 字体及辅助技术，未运行全仓对局；通用 `game_assets.browser.cjs` 本轮未重跑，其此前记录的首页脚本白名单问题不在本次修改范围，不宣称通用资源验收或全平台验证全部通过。完整候选地图自然纵向展开和窄屏姓名省略为保留处理。

### 2026-12-02 补充：无法放置时的 5×5 候选框

- 红色无效预览时在棋盘上显示蓝色虚线 5×5 框，并在棋盘下方显示候选序号／总数和前后切换。完全无合法放置而需弃置时同样展示；合法预览、取消或查看其他玩家地图时隐藏。
- 枚举所有能包含已放领土与城堡的五格窗口：横向起点从 `maxX - 4` 到 `minX`，纵向同理，不把无效预览算作已放领土。默认选框靠近预览，修改预览时重新选取；手动切换可循环查看全部候选，仅剩一框时不显示切换按钮。
- 一次只描一个框，避免最多 25 个框叠成网格。蓝框透明且不接管点击／滑动，不锁定边界、不移动预览、不发送游戏动作，也不代表框内无需地形匹配。保留红色无效原因、合法圆点和所有合法动作；Help 新增中英 Frames 页，框说明支持 Explain 和悬停／轻触提示。
- 本轮增量文件为 `static/games/kingdomino.js`、`static/games/kingdomino.css`、`static/game_assets.js`、`static/index.html`、`tests/kingdomino.browser.cjs`、本文件。JS／CSS 升至 v5／v4，首页 manifest v371。保留此前 UI 改动、其他游戏改动与未跟踪文件，不改后端规则或 HTML。
- `tests/kingdomino.browser.cjs` 通过，新增城堡单格的 25 框无遗漏／无重复、五格宽领土的 5 框横界固定、完整 5×5 的唯一框、循环前后切换、框不包含无效预览、每框容纳全部已放格、精确五格宽高、合法／取消隐藏、不挡地图点选、不发送动作、滚动不误切换与不跳页、其他玩家地图不显示、双语 Help／Explain。原有真实双人首轮、重连、全员轮末弹框等回归继续通过。
- Chrome 320／390／1024／1440px 检查并目视复核无效预览候选框，另复核 320px 超跨度与唯一框；无横向溢出或控件重叠。截图保存在忽略目录 `tmp/kingdomino-ui/placement-invalid-*.png`、`frame-span-limit-*.png`、`frame-only-option-*.png`。框线作为用户要求的地图提示覆盖在格线边缘，不遮盖地形内容。
- 四款 Help 浏览器回归、前端样式／Help 合约 13 项、JS 与浏览器测试语法、Kingdomino stub smoke、`git diff --check` 通过。本次范围按 DEV_GUIDE 完成桌面与移动布局／交互检查；未做实体设备／Safari／辅助技术或通用资源浏览器复验，沿用前述范围与例外，不宣称全项目全平台通过。

## 2026-12-02 政变手机紧凑布局与决策指引

### 范围与界面

- 仅调整 Coup 的客户端呈现与帮助，不改后端规则、合法行动、手牌隐私、Socket.IO 载荷或终局全员确认机制。保留工作区内其他游戏、公共模块和未跟踪文件的并行改动。
- 手机将自己的角色牌、行动和玩家状态都压为两列，缩小 caption、卡片和区块间距。牌上保留角色图标、名称和能力，行动卡分别显示名称、收益／费用、角色要求或不可用原因。桌面将手牌与当前决策并排。
- 主板只显示当前需要处理的行动或响应，不在等待期间铺满禁用按钮。角色参考与日志默认折叠，参考保留三张同角色牌的提示，日志内部可滚动。玩家卡保留姓名、颜色标记、金币、影响力、已失去的角色，并突出当前决定者；窄屏省略长名，轻触／悬停可看全名和完整状态，提示三秒消失。
- 提供按阶段变化的短提示：该选行动、等待谁响应、质疑／阻挡、失去影响力、交换保留几张和终局确认。当前声称显示行动者、声称角色、目标与阻挡者；失去影响力时显示最近的公开事件，避免不明白为何要翻牌。

### 上手与交互

- 行动和阻挡都明确允许虚张声势，不因实际手牌限制可声称角色。10 金币时只展示必选的政变，刺杀／政变金币不足时在按钮上直接说明所需与现有数量，Explain 也包含禁用原因。
- 用 Allow claim、Allow action、Allow block 区分放弃质疑声称、放弃阻挡行动、放弃质疑阻挡，各附本次后果。质疑与阻挡提供原地风险说明和确认，行动目标显示姓名、金币、影响力及选中状态，确认附近保留 Cancel；Escape 或周围空白可撤销选择。
- 失去影响力和换牌都显示当前已选／需要数量。未选足不能确认，选择不自动跳回页首，触摸滑动不会选中行动或角色。等待、旁观和出局时不提供无关操作，也不泄露别人的手牌或换牌选择。
- 双语 Help 新增 First turn／快速上手与 Responding／我该怎么响应章节，解释影响力就是生命、金币不是分数、行动流程、虚张声势、质疑与阻挡的区别，以及刺杀质疑失败可能连续失去两张影响力。沿用紧凑右对齐的中／英／Close、固定章节 tabs、正文独立滚动和 Escape；修正 Explain 中遗留的其他游戏描述。

### 文件与验收

- 修改 `static/games/coup.js`、`static/games/coup.css`、`static/games/coup.html`、`static/game_assets.js`、`static/index.html`、本文件，新增 `tests/coup.browser.cjs`。Coup JS／CSS／markup 升至 v3／v2／v2，首页 manifest 升至 v379；未修改公共 CSS 或其他游戏资源版本。
- Chrome 触摸上下文检查 320、390px，桌面检查 1024、1440px，并人工复核主回合、响应、换牌、失去影响力、六人局和终局截图。额外检查 320×568、390×667 短屏的目标确认、换牌和翻牌操作；未发现整页横向滚动、内容溢出或相邻控件重叠，Help／Reconnect 保持同行。截图与尺寸记录保存在忽略目录 `tmp/coup-ui/`。
- 两人主回合面板高度约为 320px 宽时 519px、390px 宽时 503px；六人局约为 629／613px。短屏、较多玩家、选目标确认和终局明细允许自然纵向滚动，不把主要操作塞进小型内部滚动区，不承诺所有状态一屏放完。
- `tests/coup.browser.cjs` 通过，包含真实双浏览器收税、偷取、阻挡、换牌、质疑、失去影响力和刷新重连，另用后端生成的确定性公开状态覆盖各阶段、两种保留数量、10 金币强制政变、等待／旁观／出局、手牌隐私、禁用解释、目标高亮与确认、Cancel／Escape、滚动不误选与不跳页、长名三秒提示、双语 Help。四款 `tests/short_games_help.browser.cjs` 通过，覆盖四档宽度、固定 tabs、中英切换和 Close／Escape。
- Coup 限定的 Help 合约 11 项、JS 与浏览器脚本语法、stub smoke 和 `git diff --check` 通过。完整 `tests.test_frontend_style_assets`／`tests.test_help_contract` 最终联跑 13 项通过，其中 1 项跳过；较早一轮曾遇到并行开发中的 `flower_fields` Explain 键 `take_bees` 无解释的瞬时失败，本任务未修改该游戏，外部更新后复验通过。UI-only，不运行后端逻辑或全仓测试。
- 本次范围完成 DEV_GUIDE 的手机／桌面布局与相关交互检查，不宣称全项目、全平台全部通过。未实测实体 iOS／Android、Safari、Windows 字体或辅助技术；通用 `game_assets.browser.cjs` 本轮未重跑，沿用此前首页脚本白名单问题的记录。Room Control dock 与浮动提示的覆盖沿用既有允许行为。


## 2026-12-06 Help 布局统一验收

### 请求范围与结果

- 修复德州扑克 Help／Explain 的初始化遗漏。给以下 48 款未分 Tab 的 Help 增加双语基本规则及完整章节；并修复共享弹窗和 6 款自定义弹窗的滚动与手机标题栏。
- 标题、中／英／Close 单行排列，语言与关闭按钮右对齐。四档宽度实测标题栏高 37–41px；章节栏不随正文滚动，仅正文独立滚动，切换章节正文归零，长章节名不撑出弹窗。
- 保留原有完整规则、计分表与实时公开参考，不用简短摘要替换原内容。打开 Help 先退出 Explain，Escape 优先关闭 Help，关闭后返回入口焦点；隐藏游戏面板时关闭迁移后的 Help。没有更改游戏规则、AI、服务端动作、Room Control 或真实房间数据。
- 本轮验收基准为当时资源清单中的 157 款游戏。共享样式覆盖已使用共享 Help 的游戏；6 款自定义 Help 分别为诈赌巫师、拉斯维加斯、世界巡游·澳洲、战国时代、种豆：骰子游戏和女巫坩埚。

### 修改文件清单

共享文件：`static/games/shared_help.js`、`static/style.css`、`static/game_assets.js`、`static/index.html`。新增 `obgRegisterGameHelp(config)`／`obgOpenGameHelp(gameId, sources)`，在原有 Help／Explain API 上增加无损迁移和动态参考支持。相应 JS、CSS、manifest 与首页缓存版本已更新；本轮末次记录为 shared Help v7、首页 CSS app_v165、manifest v405。

下表逐项列出 48 款迁移的主脚本、新增配置和已有设计文档；这些行之外的原游戏依赖不作替换。无专用规则文档的三款在本节记录，不新建独立设计文档。

| 游戏 | 主脚本 | 新增 Help 配置 | 设计记录 |
| --- | --- | --- | --- |
| 宇航员（`the_crew`） | `static/games/the_crew.js` | `static/games/the_crew_help.js` | `designs/task139.md` |
| 出神入画（`mind_the_lines`） | `static/games/mind_the_lines.js` | `static/games/mind_the_lines_help.js` | `designs/task132.md` |
| 电力公司（`power_grid`） | `static/games/power_grid.js` | `static/games/power_grid_help.js` | `designs/task131.md` |
| 王权骰铸（`dice_throne`） | `static/games/dice_throne.js` | `static/games/dice_throne_help.js` | `designs/task163.md` |
| 布拉格天文钟（`orloj`） | `static/games/orloj.js` | `static/games/orloj_help.js` | `designs/125.md` |
| 角斗士棋（`blokus`） | `static/games/blokus.js` | `static/games/blokus_help.js` | `designs/task11.md` |
| 卡卡颂（`carcassonne`） | `static/games/carcassonne.js` | `static/games/carcassonne_help.js` | `designs/task36.md` |
| 花砖物语（`azul`） | `static/games/azul.js` | `static/games/azul_help.js` | `designs/task42.md` |
| 圣家族大教堂（`sagrada`） | `static/games/sagrada.js` | `static/games/sagrada_help.js` | `designs/task162.md` |
| 伪装艺术（`fake_artist`） | `static/games/fake_artist.js` | `static/games/fake_artist_help.js` | `designs/task49.md` |
| 环中物语（`things_in_rings`） | `static/games/things_in_rings.js` | `static/games/things_in_rings_help.js` | `designs/task54.md` |
| 香料之路（`century_spice_road`） | `static/games/century_spice_road.js` | `static/games/century_spice_road_help.js` | `designs/task78.md` |
| 截码战（`decrypto`） | `static/games/decrypto.js` | `static/games/decrypto_help.js` | `designs/task10.md` |
| 电波同步（`wavelength`） | `static/games/wavelength.js` | `static/games/wavelength_help.js` | `designs/task67.md` |
| 问非所答（`dumb_questions`） | `static/games/dumb_questions.js` | `static/games/dumb_questions_help.js` | `designs/task70.md` |
| 瞎掰王（`nine_upper`） | `static/games/nine_upper.js` | `static/games/nine_upper_help.js` | 本节（`nine_upper`） |
| 猜字解底（`word_decode`） | `static/games/word_decode.js` | `static/games/word_decode_help.js` | `designs/task41.md` |
| 历史奇旅（`trekking_history`） | `static/games/trekking.js` | `static/games/trekking_history_help.js` | `designs/task8.md` |
| 纸牌帮（`the_gang`） | `static/games/gang.js` | `static/games/the_gang_help.js` | `designs/task23.md` |
| 盒中猫（`cat_in_box`） | `static/games/cat_in_box.js` | `static/games/cat_in_box_help.js` | `designs/task26.md` |
| 得分沙拉（`point_salad`） | `static/games/point_salad.js` | `static/games/point_salad_help.js` | `designs/task22.md` |
| 森森不息（`forest_shuffle`） | `static/games/forest_shuffle.js` | `static/games/forest_shuffle_help.js` | `designs/task59.md` |
| 斯凯岛（`isle_of_skye`） | `static/games/isle_of_skye.js` | `static/games/isle_of_skye_help.js` | `designs/task60.md` |
| 谁是牛头王（`six_nimmt`） | `static/games/six_nimmt.js` | `static/games/six_nimmt_help.js` | `designs/task28.md` |
| 叛逆公主（`rebel_princess`） | `static/games/rebel_princess.js` | `static/games/rebel_princess_help.js` | `designs/task80.md` |
| 掼蛋（`guandan`） | `static/games/guandan.js` | `static/games/guandan_help.js` | `designs/task68.md` |
| 出包魔法师（`abraca_what`） | `static/games/abraca_what.js` | `static/games/abraca_what_help.js` | `designs/task7.md` |
| 方鸟（`fang_niao`） | `static/games/fang_niao.js` | `static/games/fang_niao_help.js` | `designs/task30.md` |
| 逻辑对决（`tagiron`） | `static/games/tagiron.js` | `static/games/tagiron_help.js` | `designs/task50.md` |
| 达芬奇密码（`davinci_code`） | `static/games/davinci_code.js` | `static/games/davinci_code_help.js` | `designs/task61.md` |
| 迷失代码（`lost_code`） | `static/games/lost_code.js` | `static/games/lost_code_help.js` | `designs/task65.md` |
| 时空神探：巴黎 1920（`kronologic`） | `static/games/kronologic.js` | `static/games/kronologic_help.js` | `designs/task90.md` |
| 快艇骰子（`yahtzee`） | `static/games/yahtzee.js` | `static/games/yahtzee_help.js` | `designs/task35.md` |
| 伊斯坦堡（`istanbul`） | `static/games/istanbul.js` | `static/games/istanbul_help.js` | `designs/task44.md` |
| 淘金热（`gold_rush`） | `static/games/gold_rush.js` | `static/games/gold_rush_help.js` | `designs/19.1.md` |
| 巫师飞塔（`wandering_towers`） | `static/games/wandering_towers.js` | `static/games/wandering_towers_help.js` | `designs/task48.md` |
| 马尼拉（`manila`） | `static/games/manila.js` | `static/games/manila_help.js` | `designs/task51.md` |
| 毒药（`poison`） | `static/games/poison.js` | `static/games/poison_help.js` | `designs/task87.md` |
| 翡翠骰骨（`emerald_skulls`） | `static/games/emerald_skulls.js` | `static/games/emerald_skulls_help.js` | `designs/task93.md` |
| 鳗载而归（`wriggle_roulette`） | `static/games/wriggle_roulette.js` | `static/games/wriggle_roulette_help.js` | 本节（`wriggle_roulette`） |
| 星际卡坦（`catan_starfarers`） | `static/games/catan_starfarers.js` | `static/games/catan_starfarers_help.js` | `designs/task94.md` |
| 灵迹岛（`spirit_island`） | `static/games/spirit_island.js` | `static/games/spirit_island_help.js` | `designs/task105.md` |
| 神秘小地（`terra_nova`） | `static/games/terra_nova.js` | `static/games/terra_nova_help.js` | `designs/task106.md` |
| 塔克塔（`tacta`） | `static/games/tacta.js` | `static/games/tacta_help.js` | `designs/task84.md` |
| 巨嘴鸟（`tucano`） | `static/games/tucano.js` | `static/games/tucano_help.js` | `designs/task75.md` |
| 太阳神（`ra`） | `static/games/ra.js` | `static/games/ra_help.js` | `designs/task73.md` |
| 方舟动物园（`ark_nova`） | `static/games/ark_nova.js` | `static/games/ark_nova_help.js` | `designs/task4.md` |
| 词语雷达（`semantic_guess`） | `static/games/semantic_guess.js` | `static/games/semantic_guess_help.js` | 本节（`semantic_guess`） |

其他游戏文件：

| 范围 | 本次修改文件 | 设计记录 |
| --- | --- | --- |
| 德州扑克初始化 | `static/games/texas_holdem.js` | `designs/task39.md` |
| 诈赌巫师自定义 Help | `static/games/cheaty_mages.js`、`static/cheaty_mages.css` | `designs/task115.md` |
| 拉斯维加斯自定义 Help | `static/games/las_vegas.js`、`static/las_vegas.css` | `designs/task113.md` |
| 世界巡游·澳洲自定义 Help | `static/games/boomerang_australia.js`、`static/boomerang_australia.css` | `designs/task104.md` |
| 战国时代自定义 Help | `static/games/age_of_war.html`、`static/games/age_of_war.css` | `designs/task46.md` |
| 种豆：骰子游戏自定义 Help | `static/games/bohnanza_dice.html`、`static/games/bohnanza_dice.css` | `designs/task89.md` |
| 女巫坩埚自定义 Help | `static/games/witch_cauldron.js`、`static/games/witch_cauldron.css` | `designs/task188.md` |
| 骰子王座浅色参考卡可读性 | `static/games/dice_throne.css` | `designs/task163.md` |
| 神秘小地浅色参考卡可读性 | `static/games/terra_nova.css` | `designs/task106.md` |
| Tucano 水果参考卡可读性 | `static/tucano.css` | `designs/task75.md` |
| 方舟动物园图标参考布局 | `static/ark_nova.css` | `designs/task4.md` |

测试文件：新增 `tests/help_layout.browser.cjs`、`tests/help_layout_fixtures.py`，扩展 `tests/shared_help.browser.cjs`、`tests/test_help_contract.py`。文档文件：本文件、`designs/help_explain_guide.md` 和表内列出的 52 份现有游戏设计文档。其他并行工作中的游戏逻辑、数据、文档和暂存状态保持不动。

### 布局、交互与内容检查

- Chrome 触摸上下文 320、390px，桌面上下文 1024、1440px；使用真实按需资源加载器，验证重复加载不重复执行依赖。每款游戏切换中英文、遍历全部章节并展开详情，检查标题栏高度、语言按钮位置、非空章节、弹窗边界、无横向溢出、正文滚动不带走标题和 tabs、章节切换归零。
- 验证 Help 在 Explain 已开启时仍可点击，Help 不发送任何 `game:action`；验证 Close、Escape、回焦、关闭重开默认基本规则、隐藏面板关闭。共享专项覆盖中英章节数量不同、长标题、外侧点击、旧 Escape 拦截、动态参考重新打开后刷新。
- 以确定性后端公开视图装载复杂参考内容，检查原有段落、列表、表格和折叠说明的保留；覆盖当前英雄、状态、种族、锤子、助手、水果、任务与本人公主等。没有创建或加入真实房间，没有发送游戏动作。
- 人工复核 320、390、1024、1440px 的代表性截图及手机长参考内容；Tucano、骰子王座和神秘小地浅色参考卡补做文字对比度不低于 4.5 的检查。滚动时正文以外区域位置保持不变，未发现本次 Help 内文字重叠或弹窗超出视口。

### 检查命令与结果

本机 `PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core`，`ROOM_TEST_URL=http://127.0.0.1:8766`，服务已运行。浏览器脚本通过公开视图夹具检查 UI，不依赖修改用户房间。

```sh
PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core ROOM_TEST_URL=http://127.0.0.1:8766 HELP_TEST_OUTPUT=tmp/help-layout-final-pass node tests/help_layout.browser.cjs
PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core ROOM_TEST_URL=http://127.0.0.1:8766 HELP_TEST_OUTPUT=tmp/help-layout-reference-final node tests/help_layout.browser.cjs dice_throne terra_nova tucano ark_nova
PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core ROOM_TEST_URL=http://127.0.0.1:8766 node tests/shared_help.browser.cjs
python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names
git diff --check
git diff --cached --check
```

- 全清单浏览器检查：157 款、16,080 组状态、1,813 次可自然滚动的正文检查，零失败。
- 全清单通过后仅调整 Tucano 游戏专属文字颜色，并增加参考卡对比度断言；随后骰子王座、神秘小地、Tucano、方舟动物园定向复验 4 款、600 组状态、79 次自然滚动检查，零失败。
- 共享 Help 浏览器专项 44／44 通过；前端样式、Help 合约与前端脚本命名 17 项通过。112 个相关 JavaScript 文件通过 `node --check`，包括新增配置、游戏主脚本和依赖、共享模块、manifest 与浏览器测试。Python 3.9 的 LibreSSL 环境警告不影响结果。
- 截图与结果在忽略目录 `tmp/help-layout-final-pass/`、`tmp/help-layout-reference-final/`；日志为同名 `.log` 及 `tmp/help-shared-final.log`，不作为产品资源发布。
- 此次为 UI／帮助内容改动，未运行游戏逻辑或完整 Python 套件。既有 `tests/game_assets.browser.cjs` 本轮未重跑，其旧首页脚本白名单的问题见此前记录；本次实际资源按需加载和重复加载由新增浏览器脚本覆盖。

### 合规边界与未检查项

本次请求涉及的 Help 布局、语言按钮位置、固定章节、手机标题高度、关闭交互、内容保留与资源加载，按 `DEV_GUIDE.md`、`designs/task40.md` 和 `designs/room_control.md` 完成上述范围检查，不宣称全项目或所有规范条款全面合规。

原有精确动态目录中的部分技能、种族、锤子／助手、任务与公主说明仍为原始中／英文文本；两种语言均能访问这些参考，标题、基本规则及章节有双语版本，但本轮不是全量术语与规则翻译审计。未实测 Safari／Firefox、实体 iOS／Android／Windows、辅助技术，以及所有游戏的完整联机对局、重连和结算流程。未部署线上服务，未主动提交、暂存或创建分支；并行发生的提交不代表本任务执行了提交。

## 2026-12-15 瞎掰王（`nine_upper`）词库换血

### 范围

- 只改词库数据 `game/assets/nine_upper_terms.json` 和 `tests/test_nine_upper_game.py`，未改规则、AI、前端或资源清单。
- 初次换血后总数 60，每个难度各 20 个；同日按要求加回 5 个词、又从新增词中去掉鸱吻后，总数 64，难度分布 20／24／20；随后第二批扩充 20 个词，最终总数 84，难度分布 26／31／27（第二批明细见文末）。每档都不低于加载器要求的 18 个。新增「计算机」「医学」「数学」三个分类；难度 2 的分类提示从全部分类里取两个干扰项，新增分类自动生效。
- 词库在 `init_game` 时拷进房间状态，已在进行中的房间继续用旧词，新开一局才用新词。

### 移除（已广为人知，净移除 10 个）

| 难度 | 词条 |
| --- | --- |
| 1 入门 | 鲸落、潮汐锁定、树冠羞避、榫卯 |
| 2 进阶 | 洛希极限、语义饱和、频率错觉 |
| 3 烧脑 | 蟹化、隐生、奥伯斯佯谬 |

### 同日加回（5 个）

初次换血时一并移除了藻井、彭巴效应、莱顿弗罗斯特效应、门口效应、蔡格尼克效应，随后按用户要求加回，沿用原 id、拼音、分类、难度和定义：`caisson_ceiling`（藻井，难度 1）、`mpemba_effect`（彭巴效应，难度 2）、`leidenfrost_effect`（莱顿弗罗斯特效应，难度 2）、`doorway_effect`（门口效应，难度 2）、`zeigarnik_effect`（蔡格尼克效应，难度 2）。

### 新增（14 个，全部核对过出处）

初次换血新增 15 个；同日按要求去掉其中的鸱吻（`chiwen`），最终保留下表 14 个。

| 词条 | id | 分类 | 难度 |
| --- | --- | --- | --- |
| 铺首 | `door_ring_base` | 器物 | 1 |
| 风棱石 | `ventifact` | 地理 | 1 |
| 沙漠漆 | `desert_varnish` | 地理 | 1 |
| 群体感应 | `quorum_sensing` | 生物 | 1 |
| 糊涂窗口综合征 | `silly_window_syndrome` | 计算机 | 2 |
| 惊群效应 | `thundering_herd` | 计算机 | 2 |
| 布雷斯悖论 | `braess_paradox` | 数学 | 2 |
| 伯特兰悖论 | `bertrand_paradox` | 数学 | 2 |
| 克拉尼图形 | `chladni_figures` | 物理 | 2 |
| 春化 | `vernalization` | 植物 | 2 |
| 化感作用 | `allelopathy` | 植物 | 2 |
| 异手综合征 | `alien_hand_syndrome` | 医学 | 3 |
| 甘塞尔综合征 | `ganser_syndrome` | 医学 | 3 |
| 鱼鳞册 | `fish_scale_register` | 历史 | 3 |

核对来源：糊涂窗口综合征见 RFC 1122（经 Microsoft Learn 引用）与百度百科同名条目；铺首见中国国家博物馆藏品说明与科普中国；风棱石、沙漠漆、群体感应、春化、化感作用、布雷斯悖论见科普中国；惊群效应见百度百科；伯特兰悖论、克拉尼图形、异手综合征、甘塞尔综合征见维基百科与百度百科；鱼鳞册见中国档案资讯网与新华网安徽频道。

### 检查

- `python3 -c` 校验 JSON：总数 84，难度分布 26／31／27，id 与词名均无重复，无缺字段；被净移除的 10 个 id 与另去掉的 `chiwen` 不再出现，加回的 5 个 id 均在。
- `python3 -m unittest tests.test_nine_upper_game` 通过；总数断言由 60 改为 84，并补了「词名不重复」「每条都有拼音」两条断言。
- `git diff --check` 通过。

## 2026-12-15 瞎掰王（`nine_upper`）词库第二批扩充：猎奇／民俗／历史

### 范围

- 只改 `game/assets/nine_upper_terms.json` 和 `tests/test_nine_upper_game.py` 的总数断言（64 → 84）。
- 新增 20 个词：入门 6、进阶 7、烧脑 7。词库总数 84，难度分布 26／31／27。
- 民俗类由 1 个增至 10 个，历史类由 7 个增至 16 个；没有改动规则、AI、前端或资源清单。

### 新增词条

| 词条 | id | 分类 | 难度 | 方向 |
| --- | --- | --- | --- | --- |
| 洗三 | `third_day_bath` | 民俗 | 1 | 民俗 |
| 百家锁 | `hundred_family_lock` | 民俗 | 1 | 民俗 |
| 鬼剃头 | `gui_ti_tou` | 民俗 | 1 | 猎奇 |
| 抢孤 | `qianggu` | 民俗 | 1 | 民俗 |
| 石敢当 | `shi_gandang` | 民俗 | 1 | 民俗 |
| 撒帐 | `sazhang` | 民俗 | 1 | 民俗 |
| 枷号 | `jiahao` | 历史 | 2 | 猎奇 |
| 淋尖踢斛 | `linjian_tihu` | 历史 | 2 | 猎奇 |
| 荧惑守心 | `mars_antares` | 天文 | 2 | 猎奇 |
| 饭含 | `fanhan` | 民俗 | 2 | 猎奇 |
| 廷杖 | `tingzhang` | 历史 | 2 | 历史 |
| 凿齿 | `tooth_ablation` | 民俗 | 2 | 猎奇 |
| 打小人 | `da_xiaoren` | 民俗 | 2 | 猎奇 |
| 瓜蔓抄 | `guamanchao` | 历史 | 3 | 猎奇 |
| 冒籍 | `maoji` | 历史 | 3 | 历史 |
| 叩阍 | `kouhun` | 历史 | 3 | 历史 |
| 冰敬 | `bingjing` | 历史 | 3 | 历史 |
| 昭穆 | `zhaomu` | 礼制 | 3 | 历史 |
| 典妻 | `dianqi` | 历史 | 3 | 猎奇 |
| 腹诽 | `fufei` | 历史 | 3 | 猎奇 |

核对来源：洗三见安徽省文化馆；百家锁见搜狗百科与百度百科「长命锁」；鬼剃头见新华网与澎湃新闻；抢孤见人民网台湾频道与台湾网；石敢当见人民网理论频道；撒帐见百度百科；枷号见百度百科；淋尖踢斛见国家税务总局重庆市税务局与徐州市纪委监委网站；荧惑守心见国家航天局；饭含见中国新闻网；廷杖见人民网文化频道；凿齿见开放百科全书；打小人见中国新闻网与维基百科；瓜蔓抄见《明史·景清传》引文（正宁县人民政府网转载）；冒籍见光明日报；叩阍见中国新闻网与海外网；冰敬见光明数字报；昭穆见中国社会科学网；典妻见中国文化研究院；腹诽见北京法院网。

### 检查

- `python3 -c` 校验 JSON：总数 84，难度分布 26／31／27，id 与词名均无重复，无缺字段，20 个新 id 全部在列，`chiwen` 不在列。
- `python3 -m unittest tests.test_nine_upper_game` 通过（14 项）。
- `git diff --check` 通过。

## 2026-12-17 瞎掰王（`nine_upper`）支持线下开黑：空白说法可提交

### 需求与范围

- 线下开黑时玩家可以不打字：当面把说法说出来，然后直接点 Lock Statement。
- 不新增「线下模式」开关或配置，只放开空白提交。写了字照常显示；没写字的说法卡和结算卡显示占位「🗣️ Said aloud」。

### 改动

| 文件 | 改动 |
| --- | --- |
| `game/definitions.py` | `NINE_UPPER_ACTION_SCHEMA` 的 `submit_statement` 去掉 `statement` 的 `minLength: 1`，并把 `statement` 改为可选（保留 `maxLength: 280`） |
| `game/nine_upper.py` | `submit_statement` 接受缺失或空白字符串，清洗成 `""` 后记录；超过 280 字仍报错，非字符串仍拒绝 |
| `static/games/nine_upper.js` | 提交按钮不再因输入为空而禁用，点击时不再拦截空文本；已锁定状态改用 `statement_submitted` 判断（空白说法也能显示「已锁定 — 口头作答」）；说法卡与结算卡对空白文本显示占位；Help 与按钮 Explain 补充线下说明 |
| `static/games/nine_upper.html` | 输入框下方加一行线下说明 |
| `static/games/nine_upper.css` | 占位文本样式（`.is-spoken`） |
| `static/games/nine_upper_help.js` | 英文规则补充线下说明 |
| `static/game_assets.js`、`static/index.html` | 升级相关资源与清单版本号 |
| `tests/test_nine_upper_game.py` | 新增空白提交用例与前端契约检查；schema 用例补充空白动作 |

### 检查

- `python3 -m unittest tests.test_nine_upper_game tests.test_top_ten`：37 项通过。
- `node --check static/games/nine_upper.js`、`node scripts/smoke_load.cjs nine_upper`：通过。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：通过（跳过的 4 项属于其他游戏的默认属性用例，与本次改动无关）。
- 浏览器验收（headless Chrome + 本地服务，1 名真人 + 2 个机器人）：空白说法被接受，锁定提示、说法卡、结算卡都显示占位；320 / 390 / 1024 / 1440 四档宽度无横向溢出、无元素越界、无重叠；无页面报错。
- `git diff --check`：通过。

## 2026-12-21 瞎掰王（`nine_upper`）接入 Agent 瞎掰人

### 需求与范围

- 房间开启 Agent 后，机器人座位里的「瞎掰人」不再借用词库释义，而是由 Agent 写一条尽量像真词条的假释义，目标是骗过想想。
- 只接管机器人瞎掰人座位；老实人和想想仍走原有逻辑。不新增游戏内配置项；Agent 由房间面板的共享 Bot Agent 开关开启（原先依赖的全局 "use my Agent" 开关已在 2026-12-21 移除）。

### 改动

| 文件 | 改动 |
| --- | --- |
| `game/nine_upper.py` | 新增 `bluffer` 角色、`BLUFFER_RULES` 提示词、`agent_request` / `agent_apply` / `start_guard`；状态新增 `agent_seats`、`agent_bluffs`；结算摘要标注 `agent` |
| `game/server_hooks.py` | 新增 `agent_keeps_result_on_state_change` |
| `app.py` | Agent 结果在状态版本变化时是否保留，改为按该标志判断 |
| `static/games/nine_upper.js` | 结算卡对 Agent 写的说法显示「🤖 Agent」 |
| `static/game_assets.js`、`static/index.html` | 升级 `nine_upper.js` 与清单版本号 |
| `tests/test_nine_upper_game.py`、`tests/test_agent_room.py` | 新增 Agent 相关用例 |
| `designs/introduce_ai.md` | 记录第二个接入 |

### 提示词设计

- 静态规则告诉模型：想想只能靠比较说法本身分辨真假，真实释义是一句话、百科词条口吻、22–42 字左右；要求模型先在 `domain` / `angle` 里想好领域和角度，再写 `statement`。
- 三档难度分别提示类别策略；每次请求附一个按 key 轮换的切入角度，并回传 Agent 本轮已写的说法，避免雷同。
- 模型如果恰好知道真释义，规则要求它换一个角度写，而不是照抄真释义。
- 服务端用真实释义做相似度闸门（过近、重复、拒答、空输出都回退到规则式 bot），真实释义不发给模型。

### 检查

- `python3 -m unittest tests.test_nine_upper_game tests.test_agent_room tests.test_agent_runtime tests.test_server_hooks tests.test_agent_ui_contract tests.test_frontend_style_assets tests.test_help_contract`：130 项通过（跳过 9 项，属于其他游戏的默认属性用例）。其中 `NineUpperAgentRoomTests` 用本地假 OpenAI 端点跑通了"房间调度 → `/chat/completions` → 写入说法"的完整链路，并断言 prompt 里没有真实释义。
- `node --check static/games/nine_upper.js`、`node scripts/smoke_load.cjs nine_upper`：通过。
- 浏览器验收（headless Chrome + 本地服务，合成一份带 `agent` 标记的结算视图）：320 / 390 / 1024 / 1440 四档宽度无横向溢出、无元素越界，结算卡显示「🤖 Agent」，Room Control 出现 "use my Agent" 开关，无页面异常。截图在 `tmp/nine-upper-agent-qa/shots/`。
- `python3 -m unittest tests.test_room_session`：58 项中 57 项通过；`test_reopen_moves_players_to_new_room` 失败，原因是基线里 `game/gold_rush.py` 已声明 `requires_confirmed_end_to_reopen=True`，而该用例用未结束的对局重开，与本次改动无关。
- 完整套件 `python3 -m unittest` 未跑完：运行约 10 分钟后停在 `tests/test_incan_gold_ai.py::test_bot_games_finish_and_rematch_resets` 的机器人对局模拟上，手动中断，因此没有全套结论。
- `git diff --check`：通过。
- 未验证：真实模型写出的瞎掰质量（只用假端点跑通链路，没有调用真实模型）；320px 下徽标较长时玩家名会被省略号截断，这是现有卡片布局的行为，本次未改。
- 后续变更（2026-12-21）：全局 "use my Agent" 开关已移除，Agent 改为在每个房间内开启；瞎掰王没有自己的大厅 Agent 控件，使用房间面板的共享 Bot Agent 开关。上文验收里关于 "use my Agent" 的描述对应移除前的状态。
