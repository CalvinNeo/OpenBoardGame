# Task 215: 人生履历 · CV: The Game of Life

## 范围与来源

- 游戏 ID \`cv_life\`，2–4 人，2013 年基础盒（Filip Miłuński / Granna）。不含 Gossip（绯闻）扩充、促销卡与 CV Pocket。
- 规则来源：英文规则书附录 <https://rulespal.com/cv/rulebook>、<https://cdn.ultraboardgames.com/cv/game-rules.php>、中文规则整理 <https://www.186996.com/Rule/CV.html>。三者互相核对，冲突处以英文规则书为准。
- 卡牌数据来源：BoardGameGeek 图库 <https://boardgamegeek.com/boardgame/143986/cv/images> 的实拍原图（140 张，下载到忽略目录 \`tmp/cv_research/orig/\`），逐张转录后合并成 \`game/assets/cv_life/cards.json\`。只录入机制事实（费用、效果、胜利点），不使用任何商业插画，卡面 emoji 为本项目自选。
- BGG：<https://boardgamegeek.com/boardgame/143986/cv>。\`averageweight\` 1.84（页面 Complexity Weight 1.84/5），游戏选择器显示 1.84。\`scripts/bgg_weight_scrape.py\` 已登记 URL，但本机直连 BGG 会被 Cloudflare 拦截，数值取自 BGG 页面文本。
- 无外部模型或额外依赖。

## 规则实现

### 准备
- 童年（1–12）、青年（13–38）、壮年（39–58）、晚年（59–75）四个牌堆，洗混后牌轨翻 5 张青年卡。
- 人生目标 8 张：每人 1 张秘密目标，另公开「人数 − 1」张。
- 童年卡：4 人局用全部 12 张；2 / 3 人局用「自行车」加随机 5 / 8 张。每人 3 张，轮抽两步（选 1 留、其余传左手边，再从收到的 2 张选 1）。
- 持有「自行车」者把它翻开放进财产叠，成为起始玩家。

### 回合
1. **掷骰**：4 颗骰子（生效卡的额外骰子最多到 7 颗），可重掷 2 次；厄运骰冻结。
2. **购牌**：从牌轨买 1–2 张，用骰面符号 + 标记 + 打出的手牌支付；3 个好运可免符号费用；文字条件仍须满足。
3. **不幸**：每 3 个厄运符号弃 1 张生效卡（人寿保险可抵消一次）。
4. **写入履历**：健康 / 知识 / 关系可放栈顶或压在任意牌下；工作 / 财产必须放栈顶；事件卡留在手里；双色卡取得时选类型。带红色斜杠的维持费在回合结束前支付，付不起失去该卡。
5. **整理**：牌轨左移补满 5 张；每轮结束弃最左 1 张（2 人局每回合都弃）；牌堆抽完时触发社会援助；标记按生效卡刷新。

### 结束与计分
- 一轮结束并补完牌轨后，晚年牌堆剩余少于玩家人数即结束。
- 健康 / 知识 / 关系按张数查表（1/3/6/10/15/21/28/36/45/55）；财产按牌面分；个人目标按条件；公共目标只给完成最好者，并列各得全部分数。马拉松运动员 / 名人 / 教授生效时对应类型多算 1 张。
- 同分时履历牌少者胜，仍同分则并列。

## 状态机与动作

状态是纯嵌套 dict（\`game/cv_life.py\`）。阶段 \`phase\`：\`draft\` → \`roll\` → \`buy\` → \`misfortune\` →（下一位）→ \`round_end\` → … → \`game_over\`；牌堆抽完时插入 \`social\`。

| 动作 | 说明 |
| --- | --- |
| \`draft_pick\` | 轮抽选牌，所有人同时选，齐了自动传递 |
| \`roll\` / \`reroll\` / \`end_roll\` | 掷骰、选骰重掷、进入购牌 |
| \`play_hand\` | 打出手牌（符号、折扣、额外骰子、保险） |
| \`buy\` | 买牌轨上的牌，带 \`kind\`（双色卡）和 \`under\`（压在哪张下面） |
| \`convert\` / \`neighbor_symbol\` | 生效卡的符号转换、借用邻居工作卡符号 |
| \`end_buy\` | 结束购牌，结算厄运 |
| \`discard\` | 不幸时弃掉某个牌叠的生效卡 |
| \`social_take\` / \`social_skip\` | 社会援助免费拿牌或放弃 |
| \`next_round\` / \`confirm_end\` | 轮末与终局的全员确认 |

每个动作带 \`step\`（状态版本），过期动作直接拒绝。服务端校验全部合法性；费用支付由服务端按「先用同型符号、再用万能」自动完成，折扣在费用含对应符号时少付 1 个。

## 卡牌数据

- \`game/assets/cv_life/cards.json\`：75 张卡 + 8 张目标卡，字段为 \`id / deck / name{en,zh} / emoji / types / cost / cost_text / condition / vp / starting_player / effect / event\`。
- \`effect\`：\`tokens / dice / throws / reroll_badluck / upkeep / discount / convert / double / neighbor_work / no_more_work\`。
- \`event\`：\`tokens / dice / discount / insurance / old_age_only\`。
- 规则书点名的特殊卡（人寿保险、动物园之旅、魔术师、环球旅行、记忆大师、心理治疗、提前退休、就业中心、退休金、马拉松运动员 / 名人 / 教授）按规则书编号与效果录入，费用与符号以英文扫描图为准。
- 卡牌中文名为本项目自译，非官方译名。
- 编号存疑的卡见本文件末尾「数据存疑与推定」。

## 前端

- \`static/games/cv_life.js\`（IIFE，全局 \`renderCvLifeGameState\` / \`showCvLifeHeaderActions\`）、\`cv_life.html\`（模板片段 + Help/Explain 静态锚点）、\`cv_life.css\`（独立样式，经 \`styles\` 注册）。
- 布局：状态条 → 牌轨（5 张，主视觉）+ 牌堆计数 + 公共目标 → 骰子与符号池 + 行动按钮 → 我的履历（桌面 5 叠完整卡牌，手机 5 个药丸按钮）→ 手牌 → 玩家栏 → 可折叠日志。
- 交互：点牌轨 / 手牌 / 童年卡弹出原地确认面板（选类型、选位置、3 个好运开关、Buy / Cancel），点面板外侧或 Esc 取消；掷骰阶段点选骰子后 Reroll；点任意卡牌看完整说明；能力按钮打开转换 / 借用面板。
- 符号用 emoji：健康(➕)、知识(💡)、关系(👥)、金钱(💵)、好运(😊)、厄运(☹️)、万能(🃏)、额外骰子(🎲)、重掷(🔄)、胜利点(✌️)。费用行在卡牌上方、效果行在下方，红色斜杠表示维持费。
- Help 用 \`obgCreateHelp\`（中英切换、6 个章节 tab），Explain 用 \`obgCreateExplain\`（26 个键），非交互图标提供悬停 / 聚焦 / 触屏 3 秒提示。
- 轮末展示本轮小结并等全员 Next Round；终局展示逐项得分表并等全员 Confirm 后才允许 Play Again。

## AI 设计

\`game/cv_life_ai.py\` 的 \`choose_action(view)\` 只读公开视图，是启发式评估而非随机或首个合法动作：

- 卡牌估值 = 套装边际分（按当前张数查表）+ 标记价值 × 剩余回合估计 + 财产分 + 目标契合奖励 − 费用权重；事件卡按一次性价值折算。
- 掷骰：保留目标卡需要的符号与好运，厄运骰不动，其余重掷；已有可买好牌时停止。
- 购牌：先看手牌 / 转换 / 借用能否让目标卡变得可买，再买估值最高的卡，最多 2 张。
- 放置：健康 / 知识 / 关系牌在当前生效卡更值钱或带「多算 1 张」时压到下面，否则放栈顶。
- 不幸：优先打保险，否则弃估值最低的生效卡；社会援助拿估值最高的牌。

Select Game 中标记 🤖（已加入 \`STRATEGIC_AI_GAME_IDS\`）。

## 测试

- \`tests/test_cv_life.py\`：卡表完整性、准备与轮抽、掷骰 / 重掷 / 冻结、购牌与折扣、3 个好运、工作卡条件、不幸与保险、维持费、标记刷新、补牌与轮末弃牌、计分与平局、隐私、序列化、动作 schema，以及 2–4 人整局机器人对局。
- 共享契约：\`tests.test_help_contract\`、\`tests.test_frontend_style_assets\`、\`tests.test_game_tags\`、\`tests.test_game_dev_order\`、\`tests.test_game_picker_contract\`。
- 前端：\`node --check static/games/cv_life.js\`、\`node scripts/smoke_load.cjs cv_life\`、浏览器四档宽度检查。

## 数据存疑与推定

（构建完成后填写）
