# 《伪装艺术 (A Fake Artist Goes to New York)》电子版规则与系统设计文档

## 1. 游戏概述
《伪装艺术》是一款结合了绘画、推理和身份隐藏的派对桌游。玩家们需要共同完成一幅画作，但其中潜伏着一名不知道绘画主题的“伪装艺术家”。
- **玩家人数**：5 - 10 人（推荐 5-8 人）
- **游戏时长**：约 20 分钟（单局 5 分钟左右）
- **核心机制**：身份推理、单笔画图、投票机制、线索猜测

## 2. 角色与胜利条件
游戏分为三个阵营/角色：

1. **真艺术家 (Real Artists)**：N-1 名
   - **职责**：知道具体词汇，通过绘画向同伴暗示自己知道答案，但又不能画得太明显让伪装者猜到。
   - **胜利条件**：成功在投票环节找出伪装艺术家，且伪装艺术家未能猜中具体词汇。
2. **伪装艺术家 (Fake Artist)**：1 名
   - **职责**：只知道“类别”不知道“词汇”，需要通过观察其他人的画作来模仿和伪装，避免被发现，同时试图猜出真正的词汇。
   - **胜利条件**：在投票环节未获得最多票数；或者虽然获得最多票数，但成功猜中真正的词汇。

## 3. 电子版游戏流程与状态机 (State Machine)

### 阶段一：房间准备 (Lobby Phase)
- 玩家进入房间，选择各自代表的**画笔颜色**（系统需保证颜色不重复，用于区分画作是谁画的）。
- 房主点击开始游戏，进入下一阶段。

### 阶段二：出题与发牌 (Setup & Assignment Phase)
1. **身份分配**：系统随机抽取 1 人作为“伪装艺术家”，其余人为“真艺术家”。
2. **出题**：从题库中随机抽一个题目（包含**类别**与**词汇**）
3. **信息分发**：
   - 真艺术家的屏幕上显示**类别**与**具体词汇**（如：“类别：动物 / 题目：大象”）。
   - 伪装艺术家的屏幕上显示**类别**与**掩码**（如：“类别：动物 / 题目： [ X ]”）。

### 阶段三：绘画阶段 (Drawing Phase)
绘画采用**回合制**。每人依次画**一笔**。
1. **回合轮转**：每个参与作画的玩家共有 **X 次**作画机会。即总共进行 X 轮。这个轮数，是在 Room 中进行配置的。
2. **“一笔”的定义（核心程序逻辑）**：
   - 在电子版中，“一笔”被严格定义为：**从鼠标按下（或屏幕触控开始）到鼠标抬起（或触控结束）的连续轨迹**。
   - 玩家一旦抬起画笔，该玩家的回合立即结束，画作数据同步给所有玩家，轮到下一位玩家。
   - 需设定单回合的**时间限制**（如 8/16 秒，可以在 Room 中进行配置）。超时未作画则自动跳过或随机生成一个点。

### 阶段四：讨论与投票 (Discussion & Voting Phase)
1. 绘画 X 轮结束后，画布锁定。
2. 进入**盲投环节**：
   - 所有玩家（包含伪装者）需要在UI上点击一名玩家的头像进行投票，以找出伪装者。
   - 投票倒计时结束后，系统公布每个人的得票数。

### 阶段五：结算与猜测 (Resolution & Guessing Phase)
1. **结算最高票**：
   - 如果获得最高票的玩家**不是**伪装艺术家（或者出现平票，此时算作未抓出伪装者）：**伪装艺术家获胜**。
   - 如果获得最高票的玩家**是**伪装艺术家：伪装艺术家失败。
2. **重投机制**：
   - 首次投票出现平票时，触发**重投一次**。
   - 若重投仍平票：**伪装艺术家获胜**。

### 阶段六：计分
- **真艺术家获胜**：每位真艺术家各得 1 分。
- **伪装艺术家获胜**：伪装艺术家得 2 分，真艺术家 0 分。

## 4. 扩展规则（本次不实现）

### 伪装者最后一搏

如果伪装者被票选出来，那么伪装者可以在一个对话框中输入答案。如果他猜测的是正确的，那么伪装者获胜。

### 出题人 (Question Master)
- **身份分配**：系统随机抽取 1 人作为“出题人”，1 人作为“伪装艺术家”，其余人为“真艺术家”。
- **职责**：决定本局的“类别”和具体“词汇”。
- **出手规则**：出题人不参与绘画；绘画从出题人左手边（按座位顺序）开始。
- **胜利条件**：伪装艺术家获胜时，出题人视为同阵营获胜。
- **计分**：伪装艺术家获胜时，出题人得 1 分。

# 问答

1. X 轮数与每轮时限的配置入口具体放在哪（房主设置？开局前锁定？中途可改？）。
    Room 界面里面，你可以参考别的实现。
2. 出题人与伪装艺术家/真艺术家的座位与出手顺序：
    出题人作为扩展规则，本次不实现。
3. 超时未作画时，“自动跳过”还是“随机生成一个点”哪个为默认？
    自动跳过吧。不需要配置。
4. 平票规则：文档写“平票算未抓出伪装者”，是否始终如此？需要“重投”选项吗？
    设置重投机制，可以重投一次；重投仍平票则伪装艺术家获胜。
5. 题库与“类别/词汇”结构：是否已有题库格式与存放路径？需要中英文支持或自定义题库导入吗？
    需要支持类别。你自己生成 100 个汉语词。放到 ./game/assets/ 中，格式为 json。
6. 最后猜测的判定：由出题人手动判定还是系统做模糊匹配？若系统判定，需要明确匹配规则。
    取消最后猜测机制。
7. 计分目标：默认多少分封顶？是否在房间配置并可见于 UI？
    需要统计分数，可以参考其他实现的 Player 面板。可以一直玩。
8. 讨论与投票阶段的倒计时长度、是否允许提前结束？
    不需要倒计时，所有人都提交了，就结束。不需要提前结束。
9. 画布规格与笔刷限制：画布大小、笔刷粗细、颜色是否固定为玩家选色？
    都不可以调节。
10. 断线重连与旁观：是否需要支持重连恢复画作和角色信息？是否允许观战？
    不允许观战。遵循现在的断线重连的实现。


## 2026-12-06 Help 布局统一

为原先未分 Tab 的 Help 增加双语三句基本规则，并按原有完整规则标题拆分章节；通过独立 `_help.js` 注册到共享 Help，保留原来的 Explain、tooltip 和按需加载依赖。

标题栏与章节栏固定，仅正文滚动；中／英／Close 单行紧凑排列。切换章节重置正文滚动，保留 Escape、关闭回焦与打开后返回基本规则，不修改游戏规则或服务端动作。

本游戏已纳入 Chrome 320、390、1024、1440px 的中英文、全部章节、滚动与关闭交互检查。完整修改文件、测试命令、结果及未测平台见 [共享验收记录](task185.md#2026-12-06-help-布局统一验收)；本记录不代表完整对局或全平台验收。

## 2026-12-22 Agent 接入（artist / voter / guesser）

房间面板的共享 Bot Agent 开关开启后，Agent 可以接管机器人座位的画一笔、投票和最终猜词；真人座位永远不交给 Agent。Agent 框架与通用约定见 [designs/introduce_ai.md](introduce_ai.md)，本节只记伪装艺术自己的取舍。2026-12-23 起改为必需角色、没有 fallback：Agent 不可用时阻塞房间等 Retry，不再回退内置 bot；出资人不能出资的座位同样阻塞房间，不再交给内置 bot；同日晚些时候按真实存档复盘，又改写了真艺术家的画法 prompt，并把投票理由改成一句简短中文（见下）。

- 角色（都在 `game/fake_artist.py`，均为 `required=True`，没有 `fallback`；开过 Agent 的房间不能移除 Agent）：
    - `artist`：轮到机器人座位时输出一条不抬笔的折线 `{points, reason}`，2–40 个点，画布 640×480。
    - `voter`：投票 / 重投阶段指认伪装艺术家 `{suspect, reason}`，`suspect` 是 `context.suspects` 的编号（不含自己）。
    - `guesser`：伪装者是机器人且被投出时猜词 `{guess, reason}`；同类别的候选词只是提示（prompt 要求优先从中选），游戏接受任意非空文本。
- 画作怎么给模型：画布只在浏览器里，服务端只存笔画点。`_agent_render_strokes` 用 Pillow 按笔画重画成 ≤512px 的 JPEG data URL 内联发送，不依赖模型端点出网；渲染失败时不调用模型、不交回内置 bot：`agent_request` 返回 `blocked` 请求（`picture_unavailable`），runner 直接阻塞房间等 Retry。除图片外，prompt 末尾还附上当前画布的 SVG 文本（`_agent_strokes_svg`，复用 Download Memories 的 `_points_to_path`，每笔最多 60 个点，坐标与模型输出的 `points` 用同一套像素系）：视觉端点读不了 SVG 图片，所以 SVG 以文本发送，JPEG 图片保留给模型看形状（2026-12-23 用户建议）。画一笔、投票、猜词三个角色都会拿到这份 SVG。
- 真艺术家怎么画（2026-12-23 复盘 47 上房间 `c6688a` 后改写）：旧 prompt 让模型「找一块空白处补一条线、画出词汇的一个主要轮廓或特征、不要把整幅画一次画完」。那一局词汇是「巧克力」，两个真艺术家 bot 一个在主体上方画了两段孤立的锯齿「蒸汽」，另一个补了杯把手和杯内波浪线，把巧克力画成了热饮杯。新 prompt 改为：先想清楚词汇指的东西长什么样，再按画布状态决定——空画布在中部（离四边 ≥40px）画主轮廓定位置和大小；已有轮廓时贴着它补标志性细节（分块、内部结构、缺口、纹理）；别人画偏时补一条把主体拉回词汇的线。分寸是「知道词汇的同伴一眼认得出，只知道类别的人还不敢确定」：不一笔画完整外形或封闭轮廓，更不画成别的东西。明确禁止和主体分开的孤立小线、蒸汽／闪光／动感线等装饰、锯齿乱线、文字／字母／数字／符号和重描旧线。`context.your_color` 告诉模型哪几笔是自己的；技术要求改为建议 4–16 个点、不自交、坐标留 20px 边距。伪装者 prompt 同步要求贴着主体、不画锯齿／自交乱线和远处孤立小线。
- 出资人可见范围：声明 `sponsor_id`。真艺术家座位的 prompt 带词汇，所以只有本身是真艺术家的出资人能出资接管；伪装者座位的 prompt 不带词汇，对任何出资人开放。出资人不是真艺术家时，真艺术家机器人座位**直接阻塞房间**（2026-12-23 起，取代原先交给内置 bot 的做法）：`agent_request` 在拼 prompt 之前返回 `blocked` 请求（`sponsor_gate`，`retryable=False`），词汇不进 prompt，不调模型，内置 bot 也不接手。已知后果：出资人恰好是伪装者的那一局，房间会停在第一个真艺术家 bot 座位上，Retry 修不好，只能全员离开。
- 回合倒计时：`agent_request` 在 artist 决策上暂停 8 秒回合倒计时，`agent_apply` 结束时按需恢复，防止超时跳过 Agent 的回合。
- 决策键：`artist:<game_token>:<game_index>:s<strokes>:<seat>`、`voter:<game_token>:<game_index>:v<vote_round>:<seat>`、`guesser:<game_token>:<game_index>:<seat>`；`game_token` 每局唯一，再来一局清空 `state["agent"]`。
- 失败处理（无 fallback）：不可用回复（点数不足 2 个、全是同一个点、`suspect` 越界或不是整数、空猜测或拒答用语、动作被游戏拒绝）抛 `AgentError` 阻塞房间；出资人门控和画作渲染失败走 `AgentRequest.blocked`，在调用模型之前就阻塞。三种情况都不回退内置 bot。一次故障周期只弹一次错误；房间停在 Agent 行动上，游戏面板覆蒙版且不可操作，蒙版只提供 Retry（没有 Remove Agent，也没有离开按钮）。
- Retry：决策键保持稳定，框架在 apply 拒绝后忘掉这条决策，所以点一次 Retry 就重新调用模型。同一决策连续 3 次（`_AGENT_MAX_ATTEMPTS`）回复不可用时，蒙版文案改为提示检查 Agent 配置，Retry 仍然保留；失败计数存在 `state["agent"]["attempts"]`，阻塞期间回合倒计时保持暂停。
- 并发与过期：过期 key 丢弃（座位已通过别的路径行动过时记 `stale`，不阻塞房间）；成功应用的决策在 `state["agent"]["done"]` 记 `agent`。`agent_keeps_result_on_state_change=True`，真人可在模型思考期间投票。
- 隐私：投票理由存 `state["agent"]["notes"]`，结算前不进任何视图；结算时随 `agent_notes` 公开。2026-12-23 起理由改为一句简短中文：prompt 要求不超过 12 个字、只写结论不写分析；服务端 `_short_reason` 把过长理由截到 14 字（优先在逗号／分句处收尾，必要时加「…」），公开视图再截一次以兼容旧存档。`bot_action_visibility` 改为只广播 `submit_vote` / `submit_final_guess` 的动作类型，结算前不暴露 bot 的票向和猜测。
- `start_guard`：Agent 已开启但未配置时拒绝开局。
- 前端：`static/games/fake_artist.js` 在 Agent 思考时显示 `🤖 名字 is thinking...`，结算得票行附带投票理由，玩家名与理由都做 HTML 转义。不新增游戏自己的 Agent 控件，不改 `static/room.js`。

验证（2026-12-23，无 fallback + 门控座位阻塞版本）：

- `python -m unittest tests.test_fake_artist_agent tests.test_fake_artist_game tests.test_agent_room tests.test_agent_runtime tests.test_server_hooks tests.test_agent_ui_contract tests.test_frontend_style_assets tests.test_help_contract`:165 条中 163 条通过（10 条是套件自带的浏览器依赖跳过；2 条失败都在 `tests.test_help_contract` 的 `got_five`，来自其他会话正在改的文件，与本改动无关）；其中 5 模块子集（`tests.test_fake_artist_agent tests.test_agent_room tests.test_agent_runtime tests.test_server_hooks tests.test_fake_artist_game`）124 条通过。另外跑了 `tests.test_things_in_rings_agent_room`、`tests.test_just_one_agent_room`、`tests.test_dare_words_integration`、`tests.test_deception_agent`、`tests.test_nine_upper_game`、`tests.test_word_sync_integration`、`tests.test_dumb_questions`、`tests.test_dnd_starter_set_agent`、`tests.test_mysterium`、`tests.test_gloomhaven_agent`、`tests.test_decrypto_agent`、`tests.test_ai_dixit`、`tests.test_blood_clocktower`，确认框架改动（拒绝后不重放、一次周期一次弹窗、新增 `AgentRequest.blocked` 分支）没有回归：333 条通过。`tests.test_room_session` 里有 1 条与本改动无关的既有失败：`test_reopen_moves_players_to_new_room`（`gold_rush` 现在要求全员确认结算后才能重开）。
- `node --check static/games/fake_artist.js`、`node scripts/smoke_load.cjs fake_artist`、`git diff --check` 通过。
- `tests/fake_artist_agent.browser.cjs`（注入渲染视图，无头 Chrome 走 DevTools 协议，不依赖 Playwright）：320 / 390 / 1024 / 1440 四个宽度 × 绘画 / 投票 / 最终猜词 / 结算，16 项全部通过：提示行与结算理由可见、玩家名与理由已转义、没有整页横向滚动、结算理由是简短中文且长度受限。
- `tests/fake_artist_agent_room.browser.cjs`（真实房间 + 本机假 OpenAI 端点，无头 Chrome 走 DevTools 协议）：同样四个宽度，104 项全部通过（每个宽度 26 项）。
    - 场景 A（模型端点返回 500）：出现蒙版、只弹一次、蒙版上只有 Retry（Remove Agent 隐藏、没有离开按钮）、游戏面板 `inert`、服务端拒绝 `game:action`、真实点击画布落在蒙版上、关掉弹窗后蒙版仍在、点一次 Retry 就重新调用模型并落笔。
    - 场景 B（模型返回 schema 合法但全是同一个点的回复）：房间阻塞（`invalid_output`）、不进运行时重试（只调用 1 次）、Retry 后调用次数 +1、同一故障周期内不重复弹窗、第三次不可用后蒙版改为提示检查 Agent 配置、外部修好后再点 Retry 恢复。
    - 场景 C（出资人是伪装者，轮到真艺术家 bot 座位）：房间以 `sponsor_gate` 阻塞、模型调用 0 次、只弹一次、蒙版只有 Retry 且面板不可操作、内置 bot 没有接手、点 Retry 仍阻塞且不重复弹窗、`game:action` 仍被拒。
- 未验证：没有接真实模型端点（只用了本机假端点），新 prompt 下真艺术家实际画成什么样只能靠 47 上的真实对局复验（本机 `llm_call` 调模型失败：证书校验失败 / 401 token is required）；完整 Python 套件没有跑完（太慢，且有与本改动无关的既有失败）。
