# Task 224: 豪赌之夜（Gambler × Gamble!!）

## 目标与范围

在 OpenBoardGame 中实现宫野华也设计、cosaic / Group SNE 出版的《Gambler × Gamble!!》（2024 重制版；繁中《豪赌之夜》由嘴嘴桌游出版；泰文版《ภารกิจปิดคาสิโน》）。3–4 人、15–30 分钟、心理博弈卡牌：每轮起始玩家明出一张运势牌，其余人暗出，求和命中自己赌徒的中奖号码即可从资金库领钱。范围包含后端规则、机器人、前端、Help / Explain / Hint、接线与测试。

## 规则来源

- 官方产品页（繁中版发行方嘴嘴桌游）：<https://jj-boardgame.com.tw/?p=2344/> — 规格、配件、流程五步、两种终局。
- BGG 436522（2024 重制版，weight 2.00）：<https://boardgamegeek.com/boardgame/436522>。
- 方格子评测（2026-11-26）：<https://vocus.cc/article/6b078a1bfd89780001c19c59> — 全文与 5 张实拍照片，赌徒牌数值由这些照片读出。
- 官方组件图（嘴嘴桌游产品页图集）：赌徒牌 0–9 各一张、运势牌 -1/0/1/2/3、庄家牌（+1 / -1 两个筹码位）、风险资金池牌（FUMBLE STOCK）、白 1 红 5 两种筹码。
- 教学与试玩视频（互相印证）：
  - XIAN 在玩桌游 #178（繁中教学）：<https://www.youtube.com/watch?v=AvSgiTh6z0o>
  - 泰文教学 วิธีเล่น：<https://www.youtube.com/watch?v=ZyAJOvR5FbU>
  - 泰文完整教学（含英文说明书原文截图）：<https://www.youtube.com/watch?v=dcy1rchtZAU>
  - 简中试玩：<https://www.youtube.com/watch?v=PfWLvTSPnks>
  - 泰文评测：<https://www.youtube.com/watch?v=vnjiBRXdnjE>
- 2016 原版（<https://boardgamegeek.com/boardgame/197071>、PTT 规则帖）仅供对照，规则不同，禁止套用。

## 已确证规则

### 配件（官方页）

运势牌 20 张、赌徒牌 40 张、庄家牌 1 张、风险资金池牌 1 张、筹码 32 枚、说明书 1 份。

### 开局准备

- 每人 3 枚面额 1 的筹码（3 亿）。
- 每人运势牌 0 与 1 各一张。
- 赌徒牌按号码 0–9 分类，普通模式朝上摆在桌面中央作为市场。
- 起始玩家由玩家决定（说明书写的是「看起来最像赌徒的人」），拿庄家牌。
- 从起始玩家开始顺时针，每人选 2 张赌徒牌，只能从 1、2、3 号里选，且两张不能同号。
- 风险资金池初始为空，旁边放公共筹码堆。

### 回合流程

1. 出牌：起始玩家明牌打出一张运势牌；其余玩家暗牌各打出一张。玩家可以谈论自己的牌，但不能给别人看。
2. 庄家加注：所有人出完后，起始玩家可以从自己持有的钱里拿 1 枚筹码放在庄家牌的 +1 或 -1 位。可以不放；放了就不能收回；不能放两枚。
3. 开牌结算：同时翻开所有运势牌并求和（含庄家加注）。总和等于某个赌徒的中奖号码时，所有持有该号码赌徒的玩家各自从公共堆领取该赌徒的收入；同一个人持有多张同号赌徒则领多份。
4. 无人中奖：持有筹码最多的人（并列最多则全部）把自己筹码的一半（向下取整）放进风险资金池。当池内金额达到或超过玩家人数时，立即平均分给所有玩家，除不尽的余数留在池里。
5. 招募或翻面：从起始玩家开始顺时针，每人执行一个行动——买一张赌徒牌（付卡面费用，若卡面有 GET 则同时获得对应数值的运势牌）、把自己面前一张赌徒牌翻到豪赌模式、或跳过。
6. 结束重整：所有人收回运势牌，庄家牌传给左手边玩家，开始下一轮。

### 赌徒牌数值（实拍照片读图）

| 号码 | 普通收入 | 豪赌收入 | 招募费 | 附赠运势牌 | 备注 |
|---|---|---|---|---|---|
| 0 | 翻面（无收入） | 10 | 0 | -1 | 只有在自己筹码为 0 时才能招募 |
| 1 | 3 | 8 | 1 | — | |
| 2 | 2 | 7 | 1 | — | |
| 3 | 2 | 6 | 1 | — | |
| 4 | 翻面（无收入） | 中奖即胜 | 10 | — | |
| 5 | 3 | 6 | 2 | 2 | |
| 6 | 4 | 7 | 2 | 2 | |
| 7 | 5 | 8 | 2 | 2 | |
| 8 | 翻面（无收入） | 中奖即胜 | 10 | 3 | |
| 9 | 6 | 10 | 3 | 3 | |

- 翻到豪赌模式后，硬币位置显示豪赌收入，旁边小字标注「普通」与普通收入；4 号与 8 号翻面后整张牌印「WIN!」。
- 豪赌模式的赌徒中奖后领走豪赌收入，并翻回普通模式。
- 0、4、8 号在普通模式中奖时不发钱，而是把自己翻到豪赌模式。
- 4 号与 8 号各只有 1 张；0 号不止 1 张。市场售完不补牌；玩家面前赌徒牌没有上限，可以重复购买同号。

### 终局

- 4 号或 8 号在豪赌模式中奖：持有者立即获胜。
- 有人获得收入后资金达到或超过 20（20 亿）：资金最多者获胜；并列时比较谁招募的赌徒牌更少，仍并列则共同获胜。

### 筹码

白色面额 1、红色面额 5，共 32 枚。

### 英文说明书原文片段（泰文教学视频 05:37 截图）

> 2. the other players each choose a Luck Card and put it face-down in front of them. Note that everybody, except for the current Starting Player, puts their cards face-down. Players can talk about their cards but cannot show them to the other players.
> 3. When everybody has put down their Luck Cards, the Starting Player can take one Chip from the money he holds and put it on the +1 or -1 side of the Starting Player Card. Only the Starting Player can do this. The Starting Player does not have to put a Chip down like this but if he does, he cannot take the Chip back. He also cannot put down two Chips.
> 4. Turn all the Luck Cards over simultaneously and calculate the total of the numbers on them. The gambler with a Winning Number equal to the total of the Luck Cards is the winner of that round.

## 仍未确证（禁止编造，按下方默认值实现并标注）

1. 1、2、3、5、6、7、9 号赌徒牌各几张（40 张扣除 0、4、8 号后剩余 37 张）。4 号与 8 号各 1 张已确证，0 号至少 2 张。
2. 20 张运势牌各数值几张；2016 原版有「每名玩家每种数值的运势牌最多一张」的规则，重制版是否保留未确证。
3. 32 枚筹码里白 1 与红 5 各多少枚。
4. 风险资金池平分阈值：三支视频里两支说「达到或超过玩家人数」，一支说「正好等于」，按「达到或超过」实现。
5. 招募阶段能否跳过：两支视频明确说可以跳过，一支未提及，按可以跳过实现。
6. 公共筹码堆是否有限：实体只有 32 枚，线上按无限供应实现。
7. 三人局的 Bot 牌堆变体（泰文视频提到用 -1、0、1、2、3 各一张的 Bot 牌堆）未实现。

### 默认数据（实现时写入 `game/assets/gambler_gamble/cards.json`，标注 unverified）

- 赌徒牌：0×2、1×6、2×6、3×6、4×1、5×5、6×5、7×5、8×1、9×3 = 40。
- 运势牌：-1×4、0×4、1×4、2×4、3×4 = 20，且每名玩家每种数值最多持有一张。
- 筹码：白 1 ×20、红 5 ×12 = 32。

## 线上实现设计

- 标识：game_id `gambler_gamble`，面板 `gamblerGamblePanel`，header 动作容器 `gamblerGambleHeaderActions`，浏览器全局统一前缀 `gamblerGamble*`。
- 阶段：`draft`（开局选 2 张起始赌徒）→ `play`（起始玩家明牌、其余人暗牌）→ `raise`（庄家加注）→ `round_result`（开牌结算后的全员确认暂停，对应 DEV_GUIDE 轮末暂停）→ `recruit`（庄家起顺时针招募 / 翻面 / 跳过）→ 下一轮 `play`；终局进入 `game_over`。
- 动作：`draft_pick`、`play_card`、`raise`（delta = +1 / -1）、`skip_raise`、`confirm_result`、`recruit`、`flip`、`pass_recruit`。
- 公开信息：赌徒牌、筹码数、已翻面状态全部公开；暗出的运势牌只对本人可见，开牌后全部公开；手牌只显示张数与本人内容。
- 结算：收入从公共堆领取；庄家加注的筹码付给公共堆；无人中奖时按规则处理并立即判断风险池平分。
- 终局判定：结算发钱后检查 4/8 号豪赌中奖与资金 ≥20；平局按「赌徒牌更少者胜，再并列共同获胜」。
- 机器人：按自家赌徒号码、已知暗牌分布与对手赌徒估计总和的启发式策略；需要真正的概率推断才在 Select Game 标 🤖。
- 配置：开局配置只放 Room 配置卡；牌张分布放在数据文件，不在主板暴露。
- Help / Explain / Hint：Help 用共享 `obgCreateHelp`（中英双语、basic 三句、≥3 个章节），Explain 用 `obgCreateExplain`，Hint 按钮放在 Help 左边并按当前合法行动给优先级与理由。
- 接线：`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`scripts/gen_dev_order.py`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`（`GAME_WEIGHT`）、`scripts/bgg_weight_scrape.py`（`GAME_URLS`）、`tests/test_gambler_gamble.py`。
- 验收：320 / 390 / 1024 / 1440 四档布局、Help / Explain / Hint、Esc 关闭、轮末暂停、触摸滚动与点击区分。

## 来源清单

- <https://jj-boardgame.com.tw/?p=2344/> — 官方产品页。
- <https://boardgamegeek.com/boardgame/436522> — 2024 重制版 BGG 条目（weight 2.00）。
- <https://vocus.cc/article/6b078a1bfd89780001c19c59> — 评测全文与实拍照片。
- <https://www.youtube.com/watch?v=AvSgiTh6z0o>、<https://www.youtube.com/watch?v=ZyAJOvR5FbU>、<https://www.youtube.com/watch?v=dcy1rchtZAU>、<https://www.youtube.com/watch?v=PfWLvTSPnks>、<https://www.youtube.com/watch?v=vnjiBRXdnjE> — 教学与试玩视频。
- <https://boardgamegeek.com/boardgame/197071> — 2016 原版条目（对照用）。

## 实现记录（2026-12-08）

- 交付文件：§game/gambler_gamble.py§、§game/assets/gambler_gamble/cards.json§、§tests/test_gambler_gamble.py§、§static/games/gambler_gamble.js§ / §.html§ / §.css§。
- 共享文件最小接线：§game/definitions.py§（注册）、§game/__init__.py§、§game/tags.py§（filler / push_your_luck / bluffing）、§game/ai_metadata.py§（bot 做精确求和分布推断，标 🤖）、§app.py§（§_public_bot_action§ 只广播 type，避免泄露 bot 暗牌）、§static/game_assets.js§、§static/index.html§（面板、header 动作、dialog 模板与版本号）、§static/app.js§（渲染分发）、§static/room.js§（GAME_WEIGHT 2.00）、§scripts/bgg_weight_scrape.py§（BGG 436522）、§game/dev_order.json§ 与 §game/updated_at.json§。
- 默认数据与未确证标注全部写在 §cards.json§ 的 §unverified§ / §unverified_fields§ / §not_implemented§。
- 实现时对未确证项的取舍：风险池阈值按「达到或超过玩家人数」；招募阶段可跳过；每名玩家每种数值的运势牌最多一张；公共筹码堆按无限供应；终局「资金 ≥20」只在本次结算确实发出收入时判定，风险池平分不计入；平局先比赌徒牌数量，再并列共同获胜；起始玩家用模块级随机选择，§seed§ 只做校验与存档。
- 未实现：三人局的 Bot 牌堆变体。
- 验收：§python3 -m unittest tests.test_gambler_gamble§ 31 项、契约模块（dev_order / ai_metadata / frontend_style_assets / help_contract）22 项、§tests.test_room_session§ 56 项通过；§node --check§ 与 §node scripts/smoke_load.cjs gambler_gamble§ 通过；浏览器验收驱动在 320 / 390 / 1024 / 1440 四档宽度通过并已目视复核截图。

## 2026-12-08 Hint 迁移到共享组件

- Hint 改用共享 `window.obgCreateHint`（`gameId: "gambler_gamble"`，按钮 `#gamblerGambleHintBtn`）。删除 `gambler_gamble.html` 的 `gamblerGambleDialog` 模板、`gambler_gamble.js` 里开关 / 语言 / Escape / 遮罩 / 回焦 / `aria-expanded` 的实现，以及 `gambler_gamble.css` 里只服务该弹窗外壳的 `.gg-dialog*` 规则；提示内容与 `.gg-hint-list` / `.gg-hint-item` 样式保留。
- 语言与 Help / Explain 共用 `obgHelpLang()` 与 `obg:help-lang`，`render(language)` 直接把语言传给 `buildHints(language)`。打开 Hint 会退出 Explain 并隐藏 tooltip；状态刷新调用 `hintWidget.refresh()`，清场调用 `hintWidget.close()`；Explain bypass、tooltip 守卫与 Escape 判断改用 `.obg-hint-dialog` / `hintWidget.isOpen()`。
- 文案按“一眼能懂”重写：每条建议一句行动加一句理由，去掉条目里的“优先级 N”和规则复述，中英文各自自然表达。建议顺序、显示的数据与计算逻辑未改。
- `.gg-hint-item ul` 文字颜色由 `var(--gg-*)` 改为 `#b9c6d6`：共享弹窗是深色底，而 `--gg-*` 只在游戏面板内有效。
- 验收：`node --check static/games/gambler_gamble.js` 通过；`node tmp/hint_check.cjs gambler_gamble 2` 42 项全部通过（320 / 390 / 1024 / 1440，无横向滚动，中英切换、Escape、`aria-expanded` 正常）。本游戏没有 Hint 逻辑测试；未运行 `tests/test_gambler_gamble.py` 与浏览器端到端脚本，未实测实体手机。
- 待共享文件维护者处理：`static/index.html` 中空的 `<template id="gamblerGambleDialog"></template>` 已无人使用；`static/game_assets.js` 中本游戏 scripts / styles / markup 的 `?v=` 由中央任务统一提升。

## 2026-12-10 进房不再等待素材加载

- 现象：部署服务器 + 手机上，点击游戏到进房之间非常卡。本地实测建房本身只要 60–110ms，但这个游戏没有设置 §loadOnStart§，房间一建好就立刻加载素材；手机上面板占满屏幕，用户看到的是 §#gameAssetsStatus§ 的「Preparing game / Loading interface and styles… 0 / 3 files ready」。素材慢时（模拟每个文件 5 秒）要约 10 秒才就绪，部署漏文件时会等满 15 秒超时再报错。
- 修复：§static/game_assets.js§ 的 §gambler_gamble§ 条目加 §"loadOnStart": true§（与 §word_sync§ 一致），大厅阶段不再加载素材，按 Start 时才加载；§static/index.html§ 的加载器版本 476 → 477。
- 验证：素材延迟 5 秒的手机视口下，进房 110ms、大厅阶段 0 个素材请求、加载条不出现；按 Start 后加载条出现并在素材就绪后正常进入对局（面板可见、市场 10 张牌、无横向滚动、无页面报错）。§python3 -m unittest tests.test_gambler_gamble tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order tests.test_ai_metadata§ 53 项通过，§node --check§ 与 §git diff --check§ 通过。
- 部署提示：服务器需要 §static/game_assets.js§、§static/index.html§ 与 §static/games/gambler_gamble.{js,html,css}§ 都是当前版本；缺文件时 Start 会在 15 秒后显示「Loading interrupted」。

## 2026-12-15 Help 段落内嵌带编号的界面截图

- 做法：不新增「界面导览」章节，而是在讲操作流程的段落里直接配上对应阶段的界面截图，图上用编号框标出这一步涉及的区域，图下用有序列表说明每个编号是什么。截图分桌面（760px 宽）与手机（390px 宽）两套，用 §<picture>§ 按视口宽度切换。
- 图片位置：§static/assets/gambler_gamble/help_{play,raise,settle,bust,recruit,online}_{desktop,mobile}.png§，共 12 张约 1.3MB，由 §tmp/gambler-gamble-ui/annotate.py§ 依据真实对局截图与元素坐标生成。
- 段落对应：一轮流程＝出牌图与加注图，开牌结算＝结算图，无人中奖＝无人中奖图，招募与翻面＝招募图，线上操作＝表头按钮图。目标与终局两段界面简单，没有配图。
- 样式：§static/games/gambler_gamble.css§ 增加 §.gg-help-figure§ / §.gg-help-legend§ / §.gg-help-note§；清单里本游戏 scripts 与 styles 的 §?v=§ 升到 3，首页加载器版本升到 497。
- 验证：桌面与手机视口下各标签页的图片都能加载（§naturalWidth > 0§）、弹窗内无横向溢出；§python3 -m unittest tests.test_help_contract tests.test_gambler_gamble tests.test_frontend_style_assets§ 47 项通过，§node --check§、§node scripts/smoke_load.cjs gambler_gamble§ 与 §git diff --check§ 通过。

## 2026-12-20 庄家加注显示在牌桌上

- 之前庄家加注后界面上没有任何地方显示 +1 / −1，玩家只看到最终总和。
- 现在牌桌区庄家(🎩)旁边多一个加注徽标（加注前隐藏），开牌后的总和行也写成「Total N · dealer +1 · hits M」。
- Explain 增加「Raise」解释项，徽标带 tooltip；样式 §.gg-raise-tag§ 用琥珀色与庄家、风险资金池区分。
- 验证：真实对局里以庄家身份点 Raise +1，徽标显示「Raise +1」、总和行显示「Total 1 · dealer +1 · hits 1」，桌面与手机视口都无横向溢出；47 项测试、§node --check§、§smoke_load.cjs§ 与 §git diff --check§ 通过。
