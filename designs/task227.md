# Task 227: 亡者神抽（Dead Man's Draw）

- `game_id` `dead_mans_draw` · 2–4 人 · `turn_mode="turn"` · 标签 `("filler", "push_your_luck")` · BGG 权重 1.32
- 编号说明：本文档最初写在 `designs/task225.md`，但并行会话随后占用了 225（赌狗的游戏）与 226（共享 Hint 对话框），因此改用下一个可用编号 227。
- 实现范围：**基础版**（十种花色、六十张战利品牌、全部花色能力）。
- 未实现（官方文本已查到，本次不做，也不编造）：17 张异能牌（Traits）、美人鱼变体与海妖赛莲特质牌、5–8 人双牌堆变体（Pirate Party）。

## 1. 规则依据

主要来源：

- Mayday Games 官方规则书全文（rulespal 转录）：设置、回合、十种花色能力、计分与平手、异能牌与变体。
- BGG 官方描述（花色名与能力一览）。
- Mayday 开发者手记：案头版与数字版的差异（实体版中藏宝图、利剑、钩子都可能导致爆炸）。
- 中文规则整理（vocus、巴哈姆特、桌游百科）：用于交叉核对花色中文名与细节。

花色中文名沿用中文版常见译法：船锚、大炮、宝箱、钩子、钥匙、海怪、藏宝图、美人鱼、水晶球、利剑。

## 2. 卡牌数据

`game/assets/dead_mans_draw/cards.json`：10 种花色 × 6 张 = 60 张，普通花色数字 2–7，美人鱼 4–9。

- 卡牌 id 布局：`id = 花色序号 * 6 + 数字序号`，前端与 Hint 都按这个布局从目录推导花色与数字，由 `test_card_ids_follow_the_catalog_layout` 保证。
- 开局：每种花色数字最小的一张（九张 2 和一张 4 分美人鱼）洗匀后**正面朝上**放成弃牌堆，其余 50 张洗匀成抽牌堆。

## 3. 状态与阶段机

状态是纯嵌套字典（与仓库其他游戏一致）：

- `players[pid].bank` 为 `{花色: [卡牌 id 从大到小]}`，叠顶就是计分牌。
- `deck` / `discard` / `river[{card, protected}]` / `kraken_needed` / `oracle_card` / `map_options` / `bust_notice`。
- `phase` 取值：`draw`、`decide`、`oracle`、`map`、`hook`、`sword`、`cannon`、`final_review`、`game_over`。

回合流程：

1. `draw`：轮到自己时必须翻牌堆顶一张（规则书：回合从翻牌开始）。
2. 花色不重复：牌进甲板区，海怪待满足计数减一，然后发动花色能力；能力需要选择时进入对应阶段，否则进入 `decide`。
3. 花色重复：爆炸，受船锚保护的牌入库，其余牌与导致爆炸的牌进弃牌堆，生成爆炸通告，回合结束。
4. `decide`：再翻一张，或收牌（海怪未满足时不能收牌）。
5. 收牌：甲板区全部入库；若同时有钥匙与宝箱，洗匀弃牌堆后补与本次入库张数相同的牌（不足则全拿）。
6. 回合结束时若抽牌堆已空，游戏结束并进入 `final_review`；否则按座位顺时针轮到下一位。

十种能力的实现要点：

| 花色 | 能力 | 实现 |
| --- | --- |
| 船锚 | 保护它之前的牌，爆炸时仍入库 | 进场时把之前的河牌标记 `protected`，爆炸时入库 |
| 大炮 | 对手任意一叠顶牌进弃牌堆 | `cannon` 阶段，强制，无目标时无效 |
| 宝箱/钥匙 | 两者同在甲板区时收牌补牌 | 收牌时检测，补牌直接入库不进甲板区 |
| 钩子 | 自己一叠顶牌进甲板区并发动能力 | `hook` 阶段，强制，自己无牌时无效 |
| 海怪 | 收牌前必须再进两张牌 | `kraken_needed += 2`，任何成功进场的牌都减一 |
| 藏宝图 | 洗匀弃牌堆翻三张，必须选一张进场 | `map` 阶段，未选中的回弃牌堆，弃牌堆空时无效 |
| 美人鱼 | 无能力，数字 4–9 | 仅数值 |
| 水晶球 | 查看牌堆顶，可翻开或放回并收牌 | `oracle` 阶段，牌堆空时无效 |
| 利剑 | 夺对手一叠顶牌，只能夺自己没有的花色 | `sword` 阶段，强制，无合法目标时无效 |

## 4. 实现中的取舍（规则书未明确或需要解释的地方）

以下 8 条取舍已由用户于 2026-12-08 确认按现状执行，不再改动。

1. **船锚用保护标记而不是立即入库。** 规则书对 Siren/Casanova 的说明提到被锚保护的牌在锚被收走后仍受保护，说明被保护的牌仍在甲板区；因此钥匙加宝箱的补牌张数按收牌时甲板区的总张数计（与规则书示例一致）。
2. **弃牌堆正面朝上**（规则书 Set Up 明确），因此除牌堆顺序外全部信息公开，牌堆构成可以从公开信息推导。视图里直接给出 `deck_suits`，Hint 与 AI 都依据它。
3. **海怪未满足但抽牌堆已空**：无法再进牌，此时允许收牌（规则书未覆盖）。
4. **水晶球与海怪同时在场**：海怪未满足时不能收牌，所以只能选择把看到的牌翻开（规则书未覆盖）。
5. **钩子、利剑、大炮、藏宝图为强制**：规则书用 MUST/must 描述，有合法目标时不能退避，即使会导致爆炸。
6. **游戏结束时机**：抽牌堆最后一张被抽出后，当前回合结束即结束游戏；水晶球只是查看、未抽出，不算。
7. **计分与平手**：每种花色取叠顶牌数字相加；平分比收藏区牌张数，仍平则共享胜利。
8. **随机数**：沿用 sea_salt_paper 的约定，`config.seed` 只在开局用一次，之后的洗牌（藏宝图、宝箱补牌）读写 `state["random_state"]`，保证存档与回放可复现。

## 5. 隐私

全部信息公开，只有一处私有：水晶球看到的牌堆顶牌。`get_public_view` 只对当前行动玩家返回 `oracle_card`，其他人只看得到 `oracle_pending`。

## 6. AI 设计（专用策略，`game/dead_mans_draw_ai.py`）

目标：在自己回合结束时最大化「自己得分增量 + 对手失分加权」。

1. **精确牌堆构成**：除牌堆外的牌全部公开，因此 bot 可以精确知道抽牌堆里剩下哪些牌，下一张的爆炸概率是精确值。
2. **候选与裁剪**：
   - `decide`：候选为翻牌与收牌。
   - `oracle`：候选为翻开看到的牌与放弃收牌。
   - `map` / `hook` / `sword` / `cannon`：先用保守启发式排序（不爆炸优先，再看收益与对手损失），取前 `MAX_CANDIDATES=4` 个进入评估。
   - 只有一个候选（例如回合开始必须翻牌）时不做评估。
3. **评估：短展开（rollout）**。对每个候选：
   - 克隆当前状态（只复制可变部分），并用评估专用的随机源重置 `random_state`，保证藏宝图与补牌的洗牌在不同展开中不同。
   - 候选为翻牌时先洗抽牌堆（模拟随机抽到哪张）；其余候选先应用动作（水晶球看到的牌已知，不洗）。
   - 之后用便宜的续局策略跑到自己回合结束，取平均结果。
   - 结果值 = 自己分数增量 + 领先对手失分 × `LEADER_WEIGHT=0.6` + 其他对手失分 × `OTHER_WEIGHT=0.25`。
4. **续局策略**：一步期望值判断。翻牌期望 = (1−p)·(当前河牌收益 + 安全牌平均收益含能力估价) + p·被锚保护的收益，与直接收牌比较，留 `DRAW_MARGIN=0.15` 余量。能力估价包含：宝箱与钥匙的补牌期望、水晶球的免费查看、船锚的保护价值、海怪强制两张的风险代价，以及钩子、利剑、藏宝图必然爆炸时的惩罚。
5. **确定性与性能**：评估随机源由 `(step, bot_id, 候选序号, ROLLOUTS)` 的 SHA-256 派生，同一状态下 `bot_move` 结果恒定。默认 `ROLLOUTS=20`，一整局三人对战约 0.2 秒；测试通过临时改写 `ROLLOUTS` 加速。
6. **爆炸通告**：机器人会立即返回 `ack_bust`，因此不会卡住牌局；rollout 克隆会把 `bust_notice` 置空，避免评估受界面停顿影响。
7. **不做的事**：不使用隐藏信息（bot 只在自己回合行动），不为异能牌与变体做任何假设。

## 7. 前端（`static/games/dead_mans_draw.*`）

- 主板突出甲板区：上方是状态行，中间是甲板区与当前可执行的按钮，下方是牌堆、弃牌堆与各家收藏区。
- 收藏区叠牌使用可点选的小片，选中后在该玩家卡片上蒙一层确认遮罩（Confirm / Cancel）；藏宝图选项同理。点击周围空白或按 Esc 取消选择，没有 Clear Selection 按钮。
- 非交互元素（牌堆构成、牌面、叠牌）带 tooltip：桌面悬停显示，手机点击显示 3 秒后自动消失。
- Hint 按钮在 Help 左边，弹窗给出排序后的建议与理由；Help 中英双语、分四个 tab；Explain 模式用 `data-dmd-explain`。
- 钩子图标：为了兼容缺少 Unicode 13 的 Windows 版本，牌面上的钩子用自绘内联 SVG，其余九种花色用 Emoji；Help 与 Explain 文字仍写 钩子(🪝)。
- 移动端：甲板区自动换行、牌名隐去、玩家卡片单列，全页无横向滚动。
- 轮到自己行动时，折叠的 Room Control 会加上红色描边（`#roomControlsPanel.collapsed.dmd-turn`）。
- 终局：得分面板列出每位玩家的总分、牌张数与各花色计分牌，全体确认后 Room Control 才开放 Play Again（app.py 的终局确认通知与 reopen 守卫、room.js 的 Reopen 按钮隐藏均已加入本游戏）。

## 8. 爆炸弹窗

- 触发：任何一次爆炸都会弹出，包括由藏宝图、钩子、利剑或水晶球带出的牌造成的爆炸，以及结束游戏的最后一次爆炸。
- 内容：谁炸的、导致爆炸的牌与来源、甲板区原有的牌（被重复的那张高亮）、沉入弃牌堆的牌，以及被船锚保住入库的牌。
- 关闭规则：必须由炸掉的人自己点 OK，之后在其他所有人都点过或 3 秒超时后关闭。其他人点 OK 只会被记录，单独点击不会关闭弹窗。
- 服务端：`_bust` 生成 `state["bust_notice"]`。通告未关闭时，所有人的唯一合法动作是 `ack_bust`，因此下一位玩家在弹窗关闭前不能行动。炸的人确认时记录时间戳，`_open_bust_notice` 在全员确认或 `BUST_ACK_TIMEOUT = 3.0` 秒后判定关闭，下一次非确认动作会清掉通告。
- 确认不受 step 锁：多人同时确认会推进 step，锁住会让真人点 OK 时撞上过期的 step。
- 机器人的确认：炸掉的机器人立即确认。已确认的机器人在「只剩超时在等」时保留一次可重复的确认，让平台循环继续检查超时；只要还有机器人没确认，先让它们确认，避免互相抢循环。
- 超时后的新视图：通告因超时解决时服务端不会主动推送状态，所以客户端在本地 3 秒关闭后补发一次确认，服务端把它当作无操作清掉通告并推送新视图，真人随即拿到真正的可执行动作。
- 前端：模态 `<dialog>`，点 OK 发送 `ack_bust`。看到炸的人已确认后，本地 3 秒关闭弹窗，与服务端的超时判定一致。
- Esc：Chrome 对 Esc 触发的 `cancel` 事件不可取消，所以同时在捕获阶段拦截 Esc 的 keydown，并在 `close` 事件上兜底重开。这是与 DEV_GUIDE「对话框支持 Esc」相反的一处例外，属于用户明确要求的关闭规则。

## 9. 接线清单

`game/dead_mans_draw.py` → `game/dead_mans_draw_ai.py` → `game/assets/dead_mans_draw/cards.json` → `game/definitions.py` → `game/__init__.py` → `game/tags.py` → `game/ai_metadata.py` → `scripts/gen_dev_order.py`（dev_order.json 与 updated_at.json）→ `static/games/dead_mans_draw.{html,css,js}` 与 `dead_mans_draw_hints.js` → `static/game_assets.js` → `static/index.html`（选项、面板容器、头部按钮容器、加载器版本）→ `static/app.js` → `static/room.js`（GAME_WEIGHT 1.32、Reopen 隐藏）→ `app.py`（seed 透出、bot 动作脱敏、终局确认通知、加入后跑 bot、reopen 守卫）→ `scripts/bgg_weight_scrape.py`（BGG 149155）→ `tests/test_dead_mans_draw.py`、`tests/dead_mans_draw_hints.cjs`、`tests/dead_mans_draw.browser.cjs`。

## 10. 测试与验收

- `tests/test_dead_mans_draw.py`：注册与种子、弃牌堆构成、卡牌 id 布局、动作校验原子性、存档往返与视图分离、十种能力、爆炸与锚、宝箱补牌、海怪计数、水晶球隐私与不可放弃、终局确认门、平手、爆炸通告的三条规则（炸的人必须点、全员点立即关、3 秒超时）、bot 跑完 2–4 人整局、bot 确定性。
- `tests/dead_mans_draw_hints.cjs`：Hint 的大厅、牌堆推导一致性、风险排序、隐私不泄露、不修改输入、确定性、爆炸通告建议。
- `tests/dead_mans_draw.browser.cjs`：无头 Chrome（CDP 驱动，本机无 Playwright）在 320、390、1024、1440 四档宽度检查 14 个真实视图夹具的溢出、裁剪与重叠，加 Help、Hint 与爆炸弹窗，以及原地确认、取消、点空白取消、tooltip、Esc、爆炸弹窗的 Esc 拦截、OK 发送 `ack_bust`、3 秒自动关闭。
- 合约测试：`test_help_contract`、`test_frontend_style_assets`、`test_game_dev_order`、`test_game_updated_at`、`test_ai_metadata`、`test_game_catalog`。
- 截图位于忽略目录 `tmp/dead-mans-draw/`。

## 11. 未确认项与例外

- 桌面端打开任何游戏对话框时 app 会把 Room Control 搬进对话框，其标题在 1024 与 1440 有既有裁剪（cockroach_poker 同样复现），验收脚本忽略 `.room-controls-layer`。
- 爆炸弹窗不能用 Esc 关闭，这是用户明确要求的关闭规则，与 DEV_GUIDE 的通用对话框约定相反。
- 弹窗打开期间会阻塞下一位玩家行动，如果炸掉的人一直不点，牌局会停住（机器人会立即确认）。
- 未检查：真实 iOS / Android / Windows 设备、真实多房间开局与重连的端到端流程、实体触屏手势（脚本用指针事件模拟）。
- `tests/test_game_tags.py` 存在与本游戏无关的既有失败（`marrakech` 缺少标签映射），未作无关修复。

## 2026-12-09：Hint 改用共享组件并精简文案

- Hint 改用 `static/games/shared_help.js` 的 `window.obgCreateHint`（设计见 `designs/task226.md`）。
  删除 `dead_mans_draw.html` 里的 `<dialog id="deadMansDrawHintDialog">` 与 Hint 按钮上失效的 `aria-controls`；
  脚本不再自己打开或关闭对话框，也不再处理 Escape、遮罩、焦点与 `aria-expanded`。
  标题、中／英切换、Close、Escape、背景点击、焦点归还与滚动位置由共享组件负责。
- `dead_mans_draw_hints.js` 的 `build(view, context, lang)` 增加 `lang`（默认 `en`）：摘要、标题、理由与注意事项全部双语，
  `render(lang)` 只按传入语言生成，不读取第二份语言来源。牌名取 `cards.json` 的 `name` / `name_zh`。
  文案按「一句做什么 + 至多一句为什么」精简，去掉期望值、样本量等内部数字；建议顺序、评分与动作不变。
- 打开 Hint 会退出 Explain、关闭 Help 并隐藏 tooltip；`render()` 调用 `hintWidget.refresh()`，
  切房与隐藏页头时 `hintWidget.close()`；Explain 的 bypass 里 `#deadMansDrawHintDialog` 改为 `.obg-hint-dialog`。
- CSS 只保留正文样式（`.dmd-hint-summary` / `.dmd-hint-list` / `.dmd-hint-caveat`）与 `.dmd-hint-dialog` 的宽度，
  删除旧外壳的边框、圆角、遮罩、标题栏与滚动容器；注意事项文字色改为深色对话框上可读的 `#9fb0c4`。
- 验收：`node --check` 通过；`tests/dead_mans_draw_hints.cjs` 13 项通过（新增中英双语完整性检查）；
  `node tmp/hint_check.cjs dead_mans_draw 2` 42/42 通过。
- 未确认：`tests/dead_mans_draw.browser.cjs` 的选择器已改为 `dialog.obg-hint-dialog .dmd-hint-list li`，但本次未重跑该脚本；
  未实测实体 iOS／Android／Windows 设备。
