# 接入 Agent（人读版本）
【Agent：请不要修改里面的任何字段】
要点：
- 不在服务器中配置 Agent 相关凭据。
- 每个玩家可以在自己的设置面板中配置 Agent，例如配置 sk、url、允许使用的模型和推理强度等。这些保存在用户的本地设备中。这个配置是被 Copy backup 和 Paste & import 按钮感知的，导出导入的时候用明文就行。
- 对于支持 Agent 的游戏，玩家在创建房间的时候，可以在 Room 界面选择使用自己配置的 Agent。
- 用户的 Agent 配置通过 HTTPS/WSS 传给服务器，用于该房间的游玩，但不随房间状态保存。即 save 文件中无法看到用户的 Agent 配置，并且房间被销毁后，这些配置在内存中也会被销毁。不考虑服务器内 Agent 信息的安全。
- 如果用户选择了 Auto save，则当前游戏涉及的 session 需要被保存到 .data/$room_id 下面的一个专门的文件夹中。这个 session 应该尽量简洁，以文本文件的形式保存，只包含足够用来 restore 之后重新跑的信息即可。重跑需要新的房主（Restore 出这个房间的人）提供自己的 Agent 凭据，并且需要通知新的 Agent 包括 room_id 的变动等事宜。
- 如果添加进入的 Agent 并不是必要的，则 Restore 的时候，允许移除 Agent。覆盖场景包括：
    + 依赖 Agent 进行判定 -> fallback 到基于规则的判定。
    + 依赖 Agent 实现的 AI bot -> fallback 到普通 AI bot 策略。
- 如果 Agent 调用失败，会进行若干次重试，如果重试失败，或者被认为是无法通过重试恢复的问题，则弹出窗口报错，报错只需要一次即可。报错完毕后，后台状态停止在 Agent 行动上。游戏界面应该无法操作，并上覆蒙版。蒙版上有按钮，点击表示已经外部解决了，可以重试调用 Agent。不需要支持“移除 Agent 并降级”或者离开房间等按钮，因为放弃这个游戏只需要全员离开就行。
- 用户点击垃圾桶图标，清理房间的时候，强行终止这个房间中所有正在执行的 Agent 的任务。
- 【重要】房间被销毁的时候，除了 Auto save 相关被保存的 session 内容，要删除掉所有这个房间中 Agent 留下的痕迹。实际上推荐这些 session 如果需要临时的工作区，则聚集在如 tmp/ 文件夹内，按照房间号划分。
- 全员离线后不再发起新的 Agent 任务（对所有游戏生效，不区分是否回合制）。

不失一般性的，如果一个游戏需要引入 Agent 作为主持人或者其他需要的角色，则：
- 对于每一个角色，引入一个 session。
- session 启动的时候，需要传入游戏的玩法，当前这个 session 的职责。以及我们期待他的输出，是人类语言，还是结构化的数据。
- 如果需要 Agent 做一轮判定，或者推动一个进程，需要传入当前的轮次，以及当前游戏的状态。

# AI 撰写的版本

## 实现说明（框架已落地）

上面的要点是需求，本节记录已经实现的行为，以及与原要点不同的地方。

### 范围
- 框架已落地。**已接入的游戏是「胆敢造词」和「独家暗语」**（房间设置里选择「玩家投票」或「Agent 判定」）**以及「截码战」**（大厅配置卡打开 Bot Agent 后，机器人队友的解码与拦截交给 Agent）**、「犯罪现场」**（大厅配置卡打开 Bot Agent 后，机器人座位的发言、指认与法医标记交给 Agent）**和「AI 画物语」**（房间面板的共享 Bot Agent 开关打开后，机器人座位的出题、出牌、投票交给 Agent）**、以及「D&D 新手套装」**（房间设置卡选择 Agent DM 后，由 Agent 担任地下城主）**和「诡秘豪宅」**（房间配置卡选择 Agent 鬼魂后，由 Agent 担任鬼魂）。游戏通过 `SERVER_HOOKS` 的 `agent_roles` / `agent_rules` / `agent_request` / `agent_apply` 接入；未声明的游戏，房间不会出现 Agent 开关。
- `agent_request` 可以额外声明第三个参数 `sponsor_id`（提供本房间 Agent 凭据的玩家 id）。`app.py` 只在钩子声明了这个参数时才传入，旧的二元钩子保持兼容。声明它的游戏必须保证 prompt 里只出现该座位本来就能看到的信息。
- **瞎掰王（`nine_upper`）也已接入**：Agent 替机器人座位里的瞎掰人写假释义，由房间面板里的共享 Bot Agent 开关开启（瞎掰王自身不提供大厅 Agent 控件），详见下文"接入：瞎掰王（bluffer）"。
- **同频共词（`word_sync`）也已接入**：Agent 替机器人座位写每轮的词，由房间面板里的共享 Bot Agent 开关开启（游戏自身不提供 Agent 控件），详见下文"接入：同频共词（wordsmith）"。
- **伪装艺术（`fake_artist`）也已接入**：Agent 替机器人座位画一笔、投票、做最终猜词，由房间面板里的共享 Bot Agent 开关开启（游戏自身不提供 Agent 控件），详见下文"接入：伪装艺术（artist / voter / guesser）"。
- 房间可在 lobby 里通过 `agent:enable` 开启或关闭 Agent（只有声明了角色的游戏可用），不再要求建房时就带上 `agent_enabled`。游戏自己的设置卡在玩家选择 Agent 相关选项时调用它。
- **没有全局开关**（2026-12-21 移除 Room Control 里的 "use my Agent"）：新房间默认不开 Agent，是否启用只在每个游戏的房间面板里决定。
- `game/server_hooks.py` 对 `game.agent_runtime` 只做类型检查导入和惰性导入（声明了角色时才导入），这样只捕获固定模块集的隔离运行时（如 guandan benchmark）不受影响。
- `/api/games` 每项带 `supports_agent`，房间状态 `room:state.agent` 给出 `supported / enabled / configured / sponsor_player_id / restored / restore_locked / removable / roles / blocked`，其中不含 URL、模型和凭据。

### Harness 与传输
- harness 是 OpenAI 兼容的 HTTP 直连（`POST {url}/chat/completions`，标准库 urllib），不使用 codex CLI。
- "加密传给服务器"只靠 HTTPS/WSS：服务端内存中持明文，不落盘、不进 `game_state` / `game_config` / 任何 emit 与日志。`http://` 只允许 localhost。
- 错误分类：auth / rate_limit / server / timeout / network / bad_request / invalid_output / not_allowed / missing_config；错误信息脱敏。
- 图片输入（2026-12-21）：`AgentRequest.images` 是可选的 `AgentImage` 列表（`label` + `data:image/…` 或 `https://` 地址）。有图时 user 消息改为 OpenAI 视觉格式的 content parts，每张图前带一行标签（`[image N] label`）；无图时仍是纯文本，老游戏不受影响。`encode_image_file()` 把本地图片缩到 512px 以内并编码成 JPEG data URL（读不出来返回 None，由游戏自行回退）。图片不进 session 文件、预览和日志。

### Session、存档与重跑
- Auto save 时，每个角色的 session 写到 `.data/<room_id>/agent_sessions/<role>.json`（只含决策记录和紧凑 transcript）。房间销毁时保留这部分内容。
- `room:load` 时把源房间的 session 目录整体拷到新房间目录，之后只读写新房间目录。
- 重跑由 Restore 的人提供凭据：服务端在 `room:load_result` 里把 `agent_restore_token` 只发给读档者，`agent:configure` 必须带上它；其他玩家会被拒绝。已配置后只有出资人可以覆盖。
- "通知 Agent room_id 变动"由运行时处理：重跑时在 prompt 里附上恢复说明（源房间号、恢复点），不把 room_id 拼进业务 prompt。
- 同一决策（`request.key`）已记录过就直接回放，不再调用模型，保证重试与读档幂等。
- 被游戏拒绝的决策不重放（2026-12-23）：`agent_apply` 抛 `AgentError` 时，runner 调用 `session.forget(request.key)` 丢掉这条记录，所以 Retry 会重新调用模型，而不是把同一条坏回复再应用一次。成功应用的决策照旧按 key 回放。

### 失败、阻塞与蒙版
- 调用失败先做有界重试（角色 `max_retries` 默认 2；auth / 请求错误不重试），仍失败则每个故障周期只弹一次 `agent:error`。一个故障周期到某一手 Agent 决策成功应用为止：`agent_error_reported` 只在成功应用后清零，所以 apply 层拒绝回复后连续点 Retry 也不会重复弹窗。
- 之后房间停在 Agent 行动上：拒绝 `game:action`、停止 bot、冻结计时器；前端在游戏面板上覆蒙版，只提供 Retry。
- 回复过期（人类在 Agent 思考期间提交动作导致 `state_version` 变化），或失败发生在一个已过期的请求上（当前 `agent_request` 的 key 已不同）时，**不阻塞房间**：runner 丢弃这次结果并重新调用 `_maybe_run_automata`，让等待中的 bot 接手。2026-12-21 修复前，丢弃路径直接返回，而 bot 在 Agent 在途时被跳过，房间会冻结（线上 47 的房间 481701 即此情况）。
- Retry 时若房间尚未配置，前端先发 `agent:configure`（带本机设置与 restore token），再发 `agent:retry`。
- Remove 只在"读档房间 + 缺配置 + 所有角色可移除"时出现，此时用角色的 `fallback` 降级。
- 游戏可以在 `AgentRequest` 上标记 `blocked={"kind", "message"}`（2026-12-23）：表示这一手无法安全地请求模型（例如 prompt 会带上出资人看不到的隐藏状态，或必需的画作图片渲染失败）。runner 在检查完凭据之后、`run_agent` 之前直接以该 kind 阻塞房间（`retryable=False`），**不调用模型**、不拼 prompt、不回退内置 bot；蒙版与弹窗照常出现，点 Retry 会重新走 `agent_request`，但门控类原因不会因 Retry 消失，只能全员离开。

### 清理
- 销毁路径（`room:delete`、`room:cleanup_empty`、大厅空房清理、reopen 旧房、shutdown）统一调用 `_destroy_room_agents`：取消在途任务、清空内存凭据与 session、删除 `tmp/agent_rooms/<room_id>`。
- 全员离线时不发起新的 Agent 调用（对所有游戏生效，不区分是否回合制）。

### 前端
- 本地存储：`openboardgame:agent_config`、`openboardgame:agent_restore_tokens`（旧的 `openboardgame:agent_use` 已不再读写）。
- 设置面板的 Copy backup 会带上 `agent`（含明文 API key，界面已明示）；Paste & import 时覆盖本机 Agent 设置。
- 房间面板的配置区有一行共享的 Bot Agent 开关（`roomAgentConfigBox`）：房间处于 lobby、该游戏声明了 Agent 角色、且游戏没有自己的 Agent 控件时显示，没有本地配置时禁用。已经自带控件的游戏（截码战、犯罪现场的开关行，胆敢造词、独家暗语、血染钟楼、D&D 新手套装、诡秘豪宅的模式选择）在 `static/room.js` 的 `GAMES_WITH_OWN_AGENT_CONTROL` 里登记，共享行对它们隐藏，避免一个房间出现两个开关。
- `window.obgRoomAgent` 给游戏设置卡提供 `hasLocalConfig()` / `openSettings()` / `setEnabled(enabled)`；本机 Agent 设置变化后会回调 `window.obgOnAgentSettingsChanged`。
- 设置面板的 Agent 区块没有 Save / Clear 按钮：表单每次编辑都会自动校验并写入本地（防抖 350ms，关闭 Settings 或按 Escape 时立即落盘）。未填完或校验不通过时保留上一次有效配置并在状态行提示；字段全部清空即移除本地配置（等同原来的 Clear）。
- 设置面板没有 Allowed models 字段：运行时只调用 Model，原白名单只会拦截保存，已移除。服务端 `AgentConfig.allowed_models` 保持为可选字段（默认空、不传即可），旧备份里带着它也能继续导入。

### 第一个接入：胆敢造词（judge）
- 角色 `judge` 是必需角色，没有 fallback：选择 Agent 判定后不会退回玩家投票。调用失败时房间阻塞，游戏面板显示蒙版，只提供 Retry。
- 词句是否来自桌面、字数是否达标仍由服务端校验；Agent 只判断词句本身是不是一句成立的汉语，返回 `{valid, reason}`，理由随结算与历史一起下发。
- 裁判标准（2026-12-22 更新）：现成常见词句（常见词语、成语、俗语、惯用语、固定搭配的短语或耳熟能详的短句）成立，固定用法里的名词并列也算（正例「风花雪月」）；按日常口语读得通、搭配自然、意思明确的正常句子也成立，哪怕是用桌上的字临时拼出来的（正例「你说旧车好」「你说旧车好慢」）；日常口语里合理省略主语、谓语等成分也成立，不要求成分齐全（正例「在好好说话」「他想在高三」）；日常聊天、网络口语、带方言色彩或话题在前的口语语序也成立，不要求像书面语那样工整（正例「你姐话是多」）。把字硬凑在一起、语序错乱、只有语法骨架而意思荒诞的组合不成立（反例「男在国里」「鸟在肉里」）；简单堆叠名词（把名词并列或用「和/与/跟」串起来、没有谓语且不是固定用法）不成立（反例「小鸟和我妹」「云和月和风」）；生搬人名（把不相干的字硬拼成一个人名）不成立（反例「路温是在好好说话」）；「老」「小」加姓拼成的称呼（如「老王」「小王」）同样算生搬人名、不成立，只有这个组合本身是有独立含义的普通词语（如「小马」「老虎」）时才按普通词语判断。语法骨架成立不等于成立，成分省略、口语语序也不等于不成立；拿不准时倾向于成立。理由要求以「成立：」或「不成立：」开头。
- 一致性：请求 `context` 带本局最近 8 条 Agent 判定（`previous_verdicts`），规则要求同类词句结论一致，并声明先例不改变标准；词句与先例都只作为数据下发。
- `start_guard` 保证选择 Agent 判定时房间的 Agent 已开启且已配置，否则拒绝开局并提示。

### 接入：瞎掰王（bluffer）
- 角色 `bluffer` 是可选角色（`required=False`），带 `fallback`：读档房间移除 Agent 后，机器人座位回到规则式 bot（借用同类别词条的释义）。`start_guard` 保证房间开启 Agent 时必须已配置凭据，否则拒绝开局。
- 座位范围：只接管**机器人座位里的瞎掰人**。老实人（真人或机器人）照常拿真实释义，想想照常由玩家担任；没有机器人瞎掰人的回合不发起 Agent 请求。
- 隐藏信息：`agent_request` 只用该座位自己的公开视图（词、读音、难度、玩家可见的类别提示、已提交人数、Agent 自己本轮已写过的说法）构造 prompt；真实释义、未公开的类别、谁是老实人都不进 prompt，也不进 `request.context`。
- 提示词：静态 `agent_rules` 说明游戏规则、想想如何分辨真假、写法要求（一句百科词条口吻、22–42 字、无保留语、不写自己恰好知道的真释义）和三档难度的类别策略。每次请求再给一个按 key 轮换的切入角度，并把 Agent 本轮已写的说法作为 `your_earlier_statements` 传回，避免多个机器人写出雷同说法。输出 schema 要求先填 `domain` / `angle` 再填 `statement`（先想后写），只有 `statement` 进入游戏。
- 服务端质量闸门（`agent_apply`）：空、长度越界、拒答或出戏用语、与真实释义过于相似（`difflib` 相似度或包含关系）、与本轮已有说法重复的输出，一律改用规则式 bot 的说法兜底。真实释义只在服务端比对，不发给模型。
- 幂等与过期：决策 key 为 `bluff:<game_index>:<round>:<term_id>:<seat>`；换词（`skip_term`）后旧 key 不再匹配，过期结果被丢弃。
- 并发：`SERVER_HOOKS.agent_keeps_result_on_state_change=True`。人类在 Agent 思考期间提交说法会让 `state_version` 变化；默认调度器会丢弃这类结果，开启该标志后结果保留，由 `agent_apply` 按 key 自行判定是否过期。"轮到 Agent 才能继续"的游戏（如胆敢造词）不受影响。
- 结算展示：结算卡对 Agent 写的瞎掰说法标注「🤖 Agent」（`last_round_summary.statements[].agent`），猜测阶段不标注。
- 测试：`tests/test_nine_upper_game.py`（`NineUpperAgentTests`）覆盖角色声明、座位选择、隐私、key、过期丢弃、兜底与结算标注；`tests/test_agent_room.py`（`ConcurrentAgentRoomTests`）覆盖并发保留结果与重新调度。

### 第二个接入：独家暗语（clue_judge / answer_judge）
- 房间设置新增「判定方式 Judge」：玩家投票（默认）或 Agent 判定。选 Agent 判定时，下拉框同时开启房间 Agent，并自动发送本机 Agent 设置。
- 两个必需角色，没有 fallback：
    + `clue_judge`：所有线索写出后触发，判断哪些线索意思相同、应互相作废，返回 `{cancel, reason}`。
    + `answer_judge`：答案与目标词不完全一致时触发，判断答案算不算对，返回 `{accept, reason}`。
- Agent 判定时 `compare` / `judge` 阶段不再给玩家和 bot 提供投票动作。所有线索已被自动作废时直接结算，不调用 Agent。
- 裁判看到的是写线索者视角（目标词 + 全部线索）。Agent 的理由可能引用被作废的线索，所以对猜词者隐藏到回合结束。
- 决策键 `just_one:<kind>:<game_token>:<round>`，`game_token` 每局唯一，重开一局不会回放上一局的裁决。
- `start_guard` 与胆敢造词一致：选择 Agent 判定但房间未开启或未配置 Agent 时拒绝开局。
- 测试：`tests/test_just_one.py`（`JustOneAgentTests`）、`tests/test_just_one_agent_room.py` 和 `tests/just_one_agent.browser.cjs`（320 / 390 / 1024 / 1440 四个宽度的浏览器验收）。

- 2026-12-22 修正：`just_one:agent_compare` / `just_one:agent_judge` 事件的 payload 不再带 `reason`（事件会广播给所有玩家，理由只保留在 state 和按视角过滤的视图里）。

### 第三个接入：截码战（decrypt / intercept）
- Agent 只接管机器人座位的决策，不影响真人座位。两个角色都是可选角色（`required = False`），都带 fallback。
    + `decrypt`：替本队的机器人队友解码。需要本队关键词，所以**只在出资人与该 bot 同队时**才发起；prompt 里只有本队 4 个关键词、本轮 3 条线索和往轮按编号归类的公开线索，不含对方关键词，也不含本轮密码。
    + `intercept`：替机器人队友拦截对方的密码。只用公开信息：对方本轮线索、往轮公开的「密码-线索」记录。
- **写线索（加密）不接 Agent**：密码对队友也是隐藏信息，把密码或「关键词→线索」的映射发给出资人的模型等于泄漏答案，所以继续走内置 bot 策略。
- 输出 `{guess: [n1, n2, n3], reason}`（3 个互不相同的 1–4 整数）。服务端再用 `_normalize_guess` 校验一次；回复不可用时回退到内置策略而不是让房间停在原地。
- 决策键 `decrypt|intercept:<game_token>:<round>:<team>`，`game_token` 每局唯一，重开一局不会回放上一局的猜测。
- fallback：读档房间移除 Agent 时，用 `pick_decrypt_guess` / `pick_intercept_guess`（内置词向量策略）给出同样形状的输出。
- `start_guard`：房间 Agent 已开启但还没配置时拒绝开局，避免第一条 bot 猜测时把房间卡住。
- `run_bots_on_reconnect=True`：截码战没有回合计时器，重连是丢弃回复或服务器 reload 之后唯一的唤醒点，重连时重新调度 bot。
- 前端：大厅 Decrypto 配置卡新增「Bot Agent」开关和状态提示（需要本机 Agent 设置 / 正在发送 / 已就绪），开关调用 `window.obgRoomAgent.setEnabled`。资源版本 `decrypto.js?v=app_v13`，首页加载器 `game_assets.js?v=727`。

### 第四个接入：犯罪现场（investigator / suspect / forensic）
- Agent 只接管机器人座位的决策，真人座位不动。三个角色都是可选角色（`required = False`），都带 fallback。
    + `investigator`：替机器人侦探／目击者发言与正式指认。只用公开信息（场景标记、所有人的手牌、讨论记录）。
    + `suspect`：替机器人凶手／帮凶发言误导；反转阶段先让帮凶、凶手各发一次言，再由凶手猜目击者。
    + `forensic`：替机器人法医选地点板、放六枚标记、换板。法医不能发言，只能通过标记给线索。
- **私有身份视图**：prompt 由被扮演座位自己的 `get_public_view` 构造，包含该座位合法可见的 `private`（身份、答案、同伙、目击者看到的嫌疑人）。
- **出资人可见范围**：`_agent_allowed` 保证 prompt 不超过出资人自己座位能看到的信息。侦探出资人不接管法医、凶手、帮凶、目击者 bot（拿不到答案或嫌疑人）；目击者出资人不接管知道答案的 bot；出资人不在座位里时只接管侦探 bot。知道答案的出资人（法医／凶手／帮凶）才可以让 Agent 接管法医和罪犯 bot。
- **每轮多次调用**：一个决策一次调用，由 `agent_request` 逐个产出，runner 链式触发下一条。法医每局 1 次地点 + 首轮 6 枚标记 + 后两轮各 1 次换板；讨论阶段每个非法医 bot 一次；陈述阶段轮到哪个 bot 哪个 bot 一次；反转阶段帮凶、凶手各一次发言加一次目击者指认。
- **多轮记忆**：回复可带 `note`（私有推理摘要，不公开），存入 `state['agent']['memo']`（不进任何玩家视图），下次作为 `your_notes` 传回；context 同时带公开讨论、自己之前的发言（`your_messages`）和案情历史。
- 簿记：已处理的决策键记在 `state['agent']['done']`，同一决策最多应用一次；`accuse_owner` 让内置 bot 在 Agent 决策过的回合不再自行指控，只负责推进（开始陈述／结束陈述／确认下一轮）。
- 输出与回退：回复映射成合法动作后走 `apply_action`；不合法或被拒绝时回退到内置 bot（发言类回退为不发言），仍不合法就不做事但仍记 done，房间不会卡住也不会循环。
- 决策键 `<role>:<case_token>:r<round>:<scope>:<seat>`（scope 为 `location`、`marker:<tile>`、`replace:<tile>`、`discussion`、`presentation`、`reversal`、`witness`）。`agent_keeps_result_on_state_change=True`：人类在模型思考期间发言或操作不会丢弃结果，`agent_apply` 自行校验键并忽略过期结果。
- 内置 bot 发言：没被 Agent 接管的机器人座位（以及没开 Agent 的房间）由内置 bot 用规则模板发言，讨论、陈述、反转三个阶段各一次，文本只来自该座位自己的视图；不经过出资人的模型。Agent 决策过某座位的发言后内置 bot 不再补话，内置 bot 已说过的座位也不会再被 Agent 请求。
- `start_guard`：房间 Agent 已开启但还没配置时拒绝开局。
- 前端：大厅 Deception 配置卡新增「Bot Agent」开关和状态提示（模板在 `static/games/deception.html`）。资源版本 `deception.js?v=3_h4`、`deception.html?v=3_h4`，首页加载器 `game_assets.js?v=730`。
- 测试：`tests/test_deception_agent.py` 覆盖角色声明、出资人可见范围、每座每阶段一次调用、记忆、非法回复回退、过期／重放、内置 bot 不再抢指控、反转顺序、start_guard，以及房间级 Agent 与内置 bot 交替推进。

### 第五个接入：AI 画物语（storyteller / card_picker / voter）
- Agent 接管机器人座位在三个阶段的决策，真人座位不动。三个角色都是可选角色（`required = False`），都带 fallback。
    + `storyteller`：机器人当讲述者时出题（`{cards: [{card, clue, ambiguity, reason}]}`，每张手牌一个候选，由服务端挑最有利的一张）。
    + `card_picker`：其他机器人在出牌阶段根据线索从手牌里选一张（`{card, reason}`）。
    + `voter`：机器人在投票阶段从公开牌池（已排除自己出的牌）里选一张（`{card, reason}`）。
- 牌是图片：prompt 用 OpenAI 视觉格式的 `image_url` content parts 发图，每张图前带标签（`hand card N` / `pool card N`）。模型只回序号，服务端再映射成 `card_id` 并校验。
- 图片来源由 `game/assets/aidixit.json` 的 `agent_image_url_template` 决定。**默认为空**：服务端把本地牌图缩成 ≤512px 的 JPEG data URL 内联进请求，任何模型端点都能用。填入公开地址模式（如 `https://raw.githubusercontent.com/CalvinNeo/aidixitgen/master/{deck}/{file}`）则模型端点自己取图、prompt 不带图片数据，但要求模型端点能访问该主机、且发布仓库与本地牌库逐张一致。
- 2026-12-22 排查：某个模型端点按 URL 取图时被 `connection reset by peer`（取图服务 `10.75.3.177` → `185.199.111.133`，即 GitHub raw CDN），而游戏服务器本机访问同一地址正常。因此默认改为内联牌图，不再依赖模型端点的出网。
- 隐藏信息：prompt 只含行动座位自己的手牌（出题 / 出牌）或公开牌池（投票），外加公开的线索、分数和目标分；其他座位的手牌、讲述者的牌、提交与票向都不进 prompt。
- **出资人可见范围**：经 2026-12-21 确认，aidixt 不做出资人座位校验——机器人手牌图会发到出资人的模型端点，出资人理论上能看到机器人手牌；换来的是 Agent 能真正替机器人出题和出牌（若按出资人可见信息限制，Agent 只能投票）。
- 线索要含糊（2026-12-22 用户反馈「出题太直白、老是 everyone guessed」后加强）：`AGENT_RULES` 新增「线索写法」段——禁止说出画面上看得见的东西、禁止概括画面，禁止用形容词 / 动词直接点破画面最显眼的特征或寓意（用户举的反例：女生背着一座房子，配「走在路上才知道什么最重」——「最重」把画面说穿了），推荐从画外的前因后果、气氛、声音、记忆或次要细节切入，并给三档尺度示例；讲述者每次请求的 prompt 写明本局猜题人数与目标（让大约一半人猜中）、要求写完自检「这句话能不能同时套到别的牌上」，并附上上一轮的公开结果（`context.last_round`：上一轮线索、结算类型、猜中人数）——全员猜中就要求这一轮更含蓄，无人猜中就要求更贴近画面，部分猜中则保持。上一轮反馈只含公开信息，不带 `card_id` 或玩家 id。
- 选对自己最有利的牌（2026-12-22）：讲述者不再只回一张牌，而是对每张手牌各回一个候选 `{card, clue, ambiguity, angle, style, reason}`；`ambiguity` 是 0-10 的含糊度（0-1 没人猜得到，4-5 一部分人能对上，8-10 一眼看穿）。服务端 `_agent_story_choice` 先取 ambiguity 3-6 的可用候选，再在其中优先选最近没用过的 angle / style（并列按离「一半人猜中」的距离、更含蓄、模型顺序），理由取被选中候选的 `reason`；不可用的候选逐条跳过，全部不可用才回退内置 bot。只回 `{card, clue, reason}` 的旧格式仍然接受。
- 线索风格与切入角度多元（2026-12-22 用户反馈「每次都是一句很诗意的句子、每次都从整体感觉出发」后新增）：讲述者每个候选除 `ambiguity` 外还要给 `angle`（whole 整体气氛 / detail 局部物件 / before_after 画外因果 / contrast 反差错位 / culture 文化联想 / quantity 数量或位置的反常）和 `style`（word 一个词 / sign 符号或极短记号 / name 人名歌名作品名地名 / question 问题或半句俗话 / line 一句短句 / phrase 短语或动作）。prompt 要求全部候选至少覆盖 3 种角度和 3 种句式，并每轮指定该座位最近没用过的组合；选牌时先取 ambiguity 3-6 的可用候选，再在其中优先选最近没用过、且命中本轮指定的 angle / style，一个可用候选都没有才退回纯 ambiguity 排序。系统按座位在 `state['agent']['story_log']` 里记录用过的 angle / style，在 `clue_log` 里记录本局公开过的线索，下一轮 prompt 里作为「最近用过 / 最近公开过」回灌，避免照抄。`AGENT_RULES` 用 11ff8f 对局里真人的写法做示范（「+1」「错位」「知道的多就会快乐吗」「冬天」「逃离」「痛苦」「特洛伊」「周杰伦」「巴黎圣母院」）。所有写法仍受「不许说出画面上的东西、不许直接点破显著特征」约束：局部物件只是选词的出发点，不能出现在线索里；原来整体列为禁词的「孤单」「害怕」改为「单独一个词不是问题，问题是这个词正好把画面说明白了」。
- 选牌理由：三个角色的 schema 都要求 `reason`（一句话理由；服务端去掉控制字符与拒答用语后截到 80 字）。理由按决策键存在 `state['agent']['reasons']`，回合进行中不公开；回合结算时按座位写进 `last_result.agent_reasons`（`card` = 出牌理由，`vote` = 投票理由），随结算进入公开视图。schema 对 `clue` / `reason` 的长度限制故意比服务端截断宽松，模型话多时不会被判 `invalid_output` 而回退到内置 bot。
- 结算展示：Last Round 里每张收到 Agent 机器人投票的画，在投票胶囊之后显示一行 `🤖 名字: 理由`（投票理由，最多两行，同一张画有多条时用 ` · ` 连接），点 / 悬停弹出的提示框里有完整理由。**本轮由 agent bot 出题时**，讲述者那张画的理由行最前面还会放一句 `🤖 名字 (storyteller): 理由`，写它为什么挑这张图出题（用户 2026-12-22 要求）；是否显示用 `agent_reasons[storyteller_id].card` 是否存在判断——该字段只对 Agent 决策写入，真人讲述者和内置 bot 不会出现这一句。出牌者（card_picker）的出牌理由仍保留在数据里但不显示（用户 2026-12-22 更正：要的是「为什么 vote 这一张」而不是「为什么出这一张」；之后只对 agent 出题补了例外）。选图理由与投票理由合在同一行，不额外增高结算区。Help 与 Explain 同步说明。理由行会让结算区变高，手牌 / 牌池的列数规划因此改为对未用完的高度打折，避免棋盘缩在一角。
- 回复不可用（序号越界、不是整数、空线索、拒答用语）或 fallback 时改用内置 bot 的随机决策，并在 `state['agent']['done']` 里记 `builtin` / `agent`；牌图一张都读不出来时，该座位直接交给内置 bot，不调用模型。
- 决策键 `<role>:<game_token>:<round>:<seat>`，`game_token` 每局唯一，重开一局不会回放上一局的决策。
- `agent_keeps_result_on_state_change=True`：真人在模型思考期间出牌 / 投票不会丢弃结果，`agent_apply` 自己按 key 判定是否过期。
- `start_guard`：房间 Agent 已开启但还没配置时拒绝开局。
- `run_bots_on_reconnect=True`（没有回合计时器，重连是丢弃回复或服务器 reload 后唯一的唤醒点）；`bot_action_visibility="type"`（bot 动作带 `card_id`，结算前属于隐藏信息）。
- 前端：aidixt 没有自己的 Agent 控件，使用房间面板的共享 Bot Agent 开关（不在 `GAMES_WITH_OWN_AGENT_CONTROL` 里）。
- 测试：`tests/test_ai_dixit.py`（`AiDixitAgentTests` 覆盖角色声明、各阶段请求、隐藏信息、过期丢弃、兜底、图片来源；`AiDixitAgentRoomTests` 用本地假 OpenAI 端点跑通「房间调度 → `/chat/completions` → 写入出牌」，并断言图片 parts 与隐藏信息）、`tests/test_agent_runtime.py`（图片输入与编码）。

### 第六个接入：环中物语（seed_clue_picker / ring_judge）
- 房间设置新增「判定方式 Judge」：知者（默认）或 Agent 判定。选 Agent 时，下拉框同时开启房间 Agent 并自动发送本机 Agent 设置；游戏登记在 `GAMES_WITH_OWN_AGENT_CONTROL` 里，共享的 Bot Agent 开关行对它隐藏。
- Agent 模式里 Agent 全面接替知者：没有知者座位，所有人都是寻找者，起手位每局轮转；原知者模式保留不变。
- 两个必需角色，没有 fallback：
    + `seed_clue_picker`：开局从 5 张候选卡里选 3 张公开线索，并给出每张卡对属性环 / 情景环的归属，返回 `{clues: [{id, memberships}], reason}`。
    + `ring_judge`：寻找者出牌后判断该卡对属性环 / 情景环的归属，返回 `{memberships, reason}`。
- 词汇环始终由服务器自动判定；全部圆环都是词汇环时，开场线索也由服务器摆放，整局不调用 Agent。
- 裁判看到的是知者视角（隐藏规则文本 + 已放好的卡牌），并要求与之前的判断保持一致。
- 隐私：隐藏规则对所有玩家保密到本局结束；Agent 的理由只存 state，结束前不进任何视图，也永不进入广播事件 payload；待裁决卡在裁决前不暴露词汇环的自动结果。
- 决策键 `things_in_rings:<kind>:<game_token>:<game_index>:<serial>`，`game_token` 每局唯一，重开一局不会回放上一局的决策。
- `agent_apply` 对输出做容错而不抛错（跳过未知 / 重复 id、用剩余候选补齐、缺失的需裁决圆环按「不在环内」、过期 key 忽略），Retry 不会因一条坏决策而反复回放。
- `start_guard`：选择 Agent 判定但房间未开启或未配置 Agent 时拒绝开局。
- 人数下限：Agent 模式最少 2 人，知者模式至少 3 人。静态 `min_players` 为 2；实际门槛走 `room_min_players`（大厅，Agent 已开启且已配置才给 2）和 `start_min_players`（开局，只认显式 `judge_mode="agent"`）两个钩子。
- 测试：`tests/test_things_in_rings.py`（`ThingsInRingsAgentTests`）、`tests/test_things_in_rings_agent_room.py` 和 `tests/things_in_rings_agent.browser.cjs`（320 / 390 / 1024 / 1440 四个宽度的浏览器验收，含失败阻塞 + Retry、未配置提示和知者模式回归）。

### 第七个接入：D&D 新手套装（dm）
- 房间设置卡新增「地下城主 DM：真人 DM（3–5 人）/ Agent DM（2–4 人）」。选 Agent DM 时下拉框同时开启房间 Agent 并发送本机设置；游戏登记在 `GAMES_WITH_OWN_AGENT_CONTROL` 里，共享 Bot Agent 行对它隐藏。
- 角色 `dm` 是必需角色，没有 fallback：Agent 担任地下城主后不会退回真人 DM。调用失败时房间阻塞，游戏面板显示蒙版，只提供 Retry。
- 虚拟 DM 席位：`dm_mode="agent"` 时 `state["dm"]="agent:dm"`，不在 `players` 里，不参与 Ready 与轮末确认；目录 `min_players` 降为 2，真人 DM 模式仍由 `init_game` 要求 3–5 人。
- 调用时机：冒险者在探索／战斗中 `say`（含带快捷意图的消息）、选路线 `travel`、掷完检定或释放需 DM 裁定的法术后（scope `ruling`）；战斗中轮到怪物时（scope `monster_turn`）。准备阶段、轮末回顾、待掷检定期间不调用。
- 输出 `{narration, note, actions[]}`：narration 作为公开旁白，note 写入 DM 私有备忘，actions 最多 12 条并逐条走 `apply_action` 校验。非法动作跳过；阶段或当前回合变化即停止本批；怪物回合结束后仍停在 DM 回合则服务器自动 `end_turn`。
- **出资人可见范围**：本游戏不声明 `sponsor_id`。DM 是裁判，prompt 含场景私有提示、怪物完整记录、检定 DC 和 DM 备忘，这些信息会发到出资人的模型端点；与 AI 画物语同样的取舍，换来 Agent 能完整主持冒险。冒险者视图不含场景提示、检定 DC 与 DM 备忘；怪物的生命、护甲、攻击、伤害、射程与速度自 2026-12-22 起对全桌公开（敌人名册），怪物的敏捷与剩余行动资源仍只给 DM。
- 决策键 `dm:<game_instance_id>:<scope>:<dm_seq>:<window_id>`；过期结果忽略。`say` 推进 `window_id`，新消息不会复用旧键。
- 快捷意图：探索阶段冒险者只通过 `say` 给 DM 发消息。快捷按钮把句子填进输入框，发送时附带 `intent`（`travel` / `rest` / `potion` / `stabilize` / `second_wind` / `buy_potion`）；规则引擎执行该意图并写入 `state["dm_intent"]`，prompt 的 `applied_intent` 告知 Agent 动作已完成，同一消息后的重复 `travel` 会被丢弃。真人 DM 模式下 `travel` 意图只是请求。
- `start_guard`：选择 Agent DM 时要求 2–4 名冒险者、至少一名真人，且房间 Agent 已开启并配置。
- 下一步建议：DM 输出可带 `options`（2–4 条、每条不超过 80 字的短句），引擎清洗后写入 `state["dm_options"]` 并随公开视图发给全队，前端渲染成「💡 DM 建议的下一步」按钮。点选只把句子填进输入框，不带规则意图，也不聚焦输入框（不弹输入法）。发新消息、移动或换阶段时清空，战斗回合不给建议。
- 多模组：游戏内可选《边陲英雄》或《范戴尔的失落矿坑》。prompt 的 `State.adventure` 与 `round.adventure` 携带当前模组的名称、目标、简介、据点与商店，`AGENT_RULES` 不写死模组名；快捷 `travel` 意图按当前模组的场景图校验。
- 测试：`tests/test_dnd_starter_set_agent.py`（模块级钩子、快捷意图与房间级端到端）、`tests/test_agent_ui_contract.py::test_dnd_starter_set_agent_dm_contract` 与 `::test_dnd_starter_set_combat_layout_contract`、`tests/dnd_starter_set_agent.browser.cjs`（320 / 390 / 1024 / 1440 四个宽度，含快捷按钮填词、发送后出发、战斗布局测量、失败阻塞 + Retry、未配置提示）。
### 第八个接入：幽港迷城（narrator）
- 房间配置卡新增 `Mode`：Classic / Agent。选 Agent 时下拉框同时开启房间 Agent（`agent:enable`）并发送本机设置；游戏登记在 `static/room.js` 的 `GAMES_WITH_OWN_AGENT_CONTROL` 里，共享的 Bot Agent 行对它隐藏。开局后配置卡隐藏，模式不可更改。
- 与经典模式并行、规则完全相同：Agent 只担任「城主」写旁白，不替玩家做决定，也不改变规则。经典模式不产生节拍。
- 角色 `narrator` 可选（`required=False`），带 `fallback`。`agent_keeps_result_on_state_change=True`，`agent_apply` 自己按 key 丢弃过期结果。
- 调用时机（节拍 `beat.kind`）：开场 `intro`、推开门 `reveal`（仅新房间被揭示时）、轮末 `round_end`、佣兵倒下 `exhaust`、遭遇结束 `ending`。`game_over` 之后框架不再调用 Agent，剩余节拍改用内置文本并清空队列。
- 输出为纯文本旁白（2 到 4 句中文）。空输出或与内置文本相同时记为 `builtin`。Agent 不可用或被移除时由 `_builtin_narration` 生成。
- 决策键 `narrate:<game_token>:<scenario_attempt>:<beat.seq>`。
- 隐私：prompt 只含公开信息（节拍、关卡与氛围文本、队伍职业／生命／手牌数／状态、已揭示房间里的敌人、最近 8 条公开日志），不含随机种子、他人手牌内容、未揭示房间、怪物能力牌与攻击修正牌顺序。不声明 `sponsor_id`。凭据只在内存，不进 `game_state` / 存档 / emit / 日志；`seed` 在房间配置同步时丢弃。
- `start_guard`：选择 Agent 模式但房间未开启或未配置 Agent 时拒绝开局。
- 上手引导：两种模式都由内置规则生成 💡 Hint（建议、理由与可直接执行的按钮）。当前后端不产出 Agent 建议，`view.guide` 私有建议管线已预留但未接入 Agent。
- 终局确认：新增 `confirm_end` 动作与 `requires_confirmed_end_to_reopen` / `notify_confirmed_end` 钩子，全员确认最终成绩后才进入 `game_over`，此时才能重开。
- 前端：模式选择与提示在 Room Control 的房间配置卡（`gloomhavenConfigBox`）。资源版本 `gloomhaven.js?v=8`、`gloomhaven.css?v=5`、`gloomhaven.html?v=3`，首页加载器 `game_assets.js?v=746`。
- 测试：`tests/test_gloomhaven_agent.py`（模式校验、角色声明、公开 prompt 隐私、过期与回退、各类节拍、start_guard、存档兼容、前端契约与房间级假 `run_agent` 集成）、`tests/test_gloomhaven.py` 与 `tests/test_gloomhaven_integration.py`（终局确认与 reopen 门控）、`tests/gloomhaven.browser.cjs`（四个宽度的浏览器验收）。

### 第九个接入：诡秘豪宅（ghost）
- 房间配置卡新增「鬼魂 Ghost：真人鬼魂（3–7 席）/ Agent 鬼魂（2–6 席）」，与难度选择放在同一张卡里；选 Agent 鬼魂时自动开启房间 Agent（`agent:enable`）并发送本机设置，游戏登记在 `static/room.js` 的 `GAMES_WITH_OWN_AGENT_CONTROL` 里，共享的 Bot Agent 行对它隐藏。开局后配置卡隐藏，模式不可更改。
- Agent 模式下没有鬼魂席位：`state["ghost"]="agent:ghost"`，所有座位都是灵媒；真人鬼魂模式保持不变（第 1 席是鬼魂）。
- 角色 `ghost` 可选（`required=False`），带规则型 `fallback`（`_ghost_fallback`）：读档房间移除 Agent 后由规则型鬼魂继续发牌和指认真凶。`max_retries=2`。
- 调用时机：`stage="ghost"` 时一次请求覆盖本回合所有待发灵媒（任务 `visions`）；`stage="culprit"` 时选真凶组并给三张共享幻象卡（任务 `culprit`）。
- Prompt 是鬼魂视角：手牌（1 起编号）、剩余乌鸦数、上次备忘，以及每位待发灵媒的当前类别、目标卡、同类候选卡和已持有的幻象卡；第二阶段给全部分组。手牌幻象卡以 ≤512px JPEG data URL 随请求发送（`AgentImage`，标签 `hand card N`）。
- 输出 schema：`visions[{psychic, cards}]`、`discard[]`、`culprit`、`shared[3]`、`note`（`note` 存 `state["agent_note"]`，不进任何视图）。`_agent_apply` 先把编号按「请求时展示的那手牌」映射成卡 id，模型漏发的灵媒由规则型鬼魂从当前手牌补发；第二阶段输出不合法时回退到 `_auto_culprit_plan`。
- **出资人可见范围**：不声明 `sponsor_id`。Agent 模式下出资人是灵媒，但鬼魂的分配表与手牌必须发给模型才能出题；这些信息只进模型端点，不进任何玩家视图（与 AI 画物语、D&D DM 同样的取舍）。
- 决策键 `ghost:<game_instance_id>:<task>:<round>:<agent_seq>`；过期结果丢弃。
- 人数门槛：目录 `min_players=2`；`room_min_players` 在房间 Agent 已开启且已配置时给 2，否则 3；`start_min_players` 只认显式 `ghost_mode="agent"`。`start_guard` 要求 Agent 模式 2–6 席、至少一名真人、房间 Agent 已开启并配置。
- 失败：重试 2 次后仍失败则赞助人收到一次错误对话框，房间停在 Agent 行动上并覆共享蒙版，只提供 Retry。
- 前端：配置卡、状态条（`🤖 Agent 鬼魂`）、Agent 思考占位与共享蒙版；Help / Explain / Hint 由游戏脚本提供，Explain 标记为 `data-mysterum-explain`。资源版本 `mysterum.js?v=7`，首页加载器 `game_assets.js?v=753`。
- 测试：`tests/test_mysterium.py`（规则、Agent 请求与隐私、容错与回退、`start_guard`、大厅门槛）、`tests/test_agent_ui_contract.py::test_mysterium_agent_ghost_contract` 与 `::test_mysterium_element_ids_exist_in_markup`、仓库外浏览器验收脚本（320 / 390 / 1024 / 1440 四个宽度，含失败阻塞 + 错误对话框 + Retry、非法 JSON 自动重试）。

### 接入：同频共词（wordsmith）
- 角色 `wordsmith` 可选（`required=False`），带 `fallback`：读档房间移除 Agent 后，机器人座位回到规则式 bot（固定练习词）。`start_guard` 保证房间开启 Agent 时必须已配置凭据，否则拒绝开局。
- 由房间面板里的共享 Bot Agent 开关开启；同频共词不提供自己的 Agent 控件，不在 `GAMES_WITH_OWN_AGENT_CONTROL` 里。
- 座位范围：只接管猜词阶段仍欠本轮词的机器人座位；队伍已完成、亮词阶段和终局不发起请求。亮词后的 `next_round` 仍由规则 bot 处理。
- 隐藏信息：`agent_request` 只用该座位自己的公开视图构造 prompt 与 `request.context`（模式、轮次、人数、队友与其他玩家名单、本队已亮历史、Used words）；`pending`、`your_word` 和其他座位未亮的词不进 prompt，也不进 context。
- 提示词：静态 `WORDSMITH_RULES` 说明两种模式的规则与选词策略（第 1 轮写最常见的大众词；之后依据本队已亮历史找队友最可能独立写出的新词；大乱斗争取与任一玩家撞词）。输出 `{word, reason}`，`word` 必填。
- 服务端质量闸门（`agent_apply`）：词先经 `normalize_word` 与 Used words 校验；空、超长、不含字母数字、含控制字符或命中已用词时改用规则 bot 的词兜底并照常落词，房间不会停在原地。
- 落词一律走 `WordSyncGame.apply_action`，保持 `revision` / `window_id` 不变量并复用同时亮词逻辑。决策 key 为 `word:<game_token>:<round>:<seat>`；过期或指向真人座位的结果丢弃。
- 并发：`agent_keeps_result_on_state_change=True`。真人可在模型思考期间提交词，结果保留，由 `agent_apply` 按 key、阶段和座位再判定。
- 展示：`state["agent_words"]` 记录 Agent 写的词与理由；公开视图只暴露已亮轮次的条目，亮词后词卡、队伍列表和 History 给这些词标 `🤖`，悬停 / 轻触 / 聚焦显示理由。
- 测试：`tests/test_word_sync.py`（`WordSyncAgentTests`）、`tests/test_word_sync_integration.py`（`WordSyncAgentRoomTests`，本地假 `/chat/completions` 端到端）、`tests/test_agent_ui_contract.py::test_word_sync_uses_the_shared_agent_switch`、`tests/word_sync.browser.cjs`（320 / 390 / 1024 / 1440 四个宽度的徽标验收）。

### 接入：伪装艺术（artist / voter / guesser）
- 三个**必需角色**（`required = True`），**没有 `fallback`**：开过 Agent 的房间不能移除它（`agent:remove` 返回 "this room requires its agent"），蒙版上也不出现 Remove Agent。由房间面板的共享 Bot Agent 开关开启；伪装艺术不提供自己的 Agent 控件，不在 `GAMES_WITH_OWN_AGENT_CONTROL` 里。
    + `artist`：轮到机器人座位画一笔时，输出一条不抬笔的折线 `{points: [[x, y], ...], reason}`（2–40 个点，画布 640×480，原点在左上角）。
    + `voter`：投票 / 重投阶段，机器人座位指认伪装艺术家 `{suspect, reason}`。`suspect` 是 `context.suspects` 的编号，名单不含投票者自己。
    + `guesser`：伪装者是机器人且被投出时做最终猜词 `{guess, reason}`。`context.candidates` 是同类别的候选词（题库里该类为空时才退回全题库），prompt 要求优先从中选择；游戏本身接受任意非空文本，候选词只是提示，不是白名单。只有空猜测或拒答用语才阻塞。
- 真艺术家的画法（2026-12-23 按真实存档复盘改写）：prompt 先让模型想清楚词汇指的东西长什么样，再按画布状态决定——空画布在中部（离四边 ≥40px）画主轮廓定位置和大小，已有轮廓时贴着它补标志性细节（分块、内部结构、缺口、纹理），别人画偏时补一条把主体拉回词汇的线；分寸是「知道词汇的同伴一眼认得出，只知道类别的人还不敢确定」，不一笔画完整外形或封闭轮廓、更不画成别的东西；明确禁止和主体分开的孤立小线、蒸汽／闪光／动感线等装饰、锯齿乱线、文字／字母／数字／符号和重描旧线；建议 4–16 个点、不自交、坐标留 20px 边距；`context.your_color` 告诉模型哪几笔是自己的。伪装者 prompt 同步要求贴着主体、不画锯齿／自交乱线和远处孤立小线。
- 图片：画布只存在于浏览器，服务端只存笔画点。`agent_request` 用 Pillow 按笔画把当前画作重画成 ≤512px 的 JPEG data URL 内联发送（`AgentImage` 标签 `drawing`）；不使用 Download Memories 的 SVG（视觉模型端点读不了）。一张图都渲染不出来时不调用模型、不交回内置 bot：`agent_request` 返回 `blocked={"kind": "picture_unavailable", ...}`，runner 直接阻塞房间；等图片支持修好后点 Retry。除图片外，prompt 末尾还附上当前画布的 SVG 文本（`_agent_strokes_svg`，复用 Download Memories 的 `_points_to_path`，每笔最多 60 个点，坐标与模型输出的 `points` 同一像素系）——视觉端点读不了 SVG 图片，所以 SVG 以文本发送，JPEG 图片保留；画一笔、投票、猜词三个角色都会拿到。
- 隐藏信息与**出资人可见范围**：声明 `sponsor_id`。真艺术家座位的 prompt 带「类别 + 词汇」，因此只有本身是真艺术家的出资人才可以出资接管；`context.word` 只对真艺术家座位给出，伪装者座位的 prompt 永不带词汇，对任何出资人开放。出资人不是真艺术家时，真艺术家机器人座位**直接阻塞房间**（2026-12-23 起，取代原先交给内置 bot 的做法）：`agent_request` 在拼 prompt 之前返回 `blocked={"kind": "sponsor_gate", ...}`，词汇不进 prompt，不调模型，内置 bot 也不接手，`retryable=False`。已知后果（用户确认接受）：出资人恰好是伪装者的那一局，房间会停在第一个真艺术家 bot 座位上，Retry 修不好，只能全员离开。
- 回合倒计时：`agent_request` 在 artist 决策上清掉 `pending_timeout` / `turn_deadline_ms`，避免 8 秒回合超时把 Agent 的回合跳过；`agent_apply` 结束时若仍在 draw 阶段且没有倒计时，就重新设置。公开视图的 `agent_pending` 让前端显示「🤖 名字 is thinking...」。
- 决策键：`artist:<game_token>:<game_index>:s<strokes>:<seat>`、`voter:<game_token>:<game_index>:v<vote_round>:<seat>`、`guesser:<game_token>:<game_index>:<seat>`。`game_token` 每局唯一；再来一局时清空 `state["agent"]`，上一局的决策不会回放。键在重试期间保持稳定（房间一直停在这一手上），靠框架忘掉被拒绝的决策来实现「Retry 重新调用模型」。
- 失败处理（无 fallback）：`agent_apply` 遇到不可用回复（点数不足 2 个、全是同一个点、`suspect` 越界或不是整数、空猜测或拒答用语、动作被游戏拒绝）时抛 `AgentError` 阻塞房间；出资人门控和画作渲染失败走 `AgentRequest.blocked`，在调用模型之前就阻塞。三种情况都不回退内置 bot。结果是：一次故障周期只弹一次 `agent:error`，房间停在 Agent 行动上，游戏面板覆蒙版且不可操作，蒙版只提供 Retry（没有 Remove Agent，也没有离开按钮）。
- Retry：点一次就重新调用模型。同一决策连续 `_AGENT_MAX_ATTEMPTS`（3）次回复不可用时，蒙版文案改为提示检查 Agent 配置（`_AGENT_REPEATED_MESSAGE`），Retry 仍然保留。失败计数在 `state["agent"]["attempts"]`；阻塞期间回合倒计时保持暂停。
- 并发与过期：`agent_keeps_result_on_state_change=True`（真人可在模型思考期间投票），`agent_apply` 自己按 key 判过期；座位已经通过别的路径行动过时丢弃该决策（记 `stale`），不阻塞房间。成功应用的决策在 `state["agent"]["done"]` 里记 `agent`。
- 展示：投票理由存 `state["agent"]["notes"]`，对局结束前不进任何视图；结算时随 `agent_notes` 进入公开视图，前端在得票行后用小字显示「理由」。2026-12-23 起理由是一句简短中文：prompt 要求不超过 12 个字、只写结论不写分析，服务端 `_short_reason` 截到 14 字（优先在逗号／分句处收尾，必要时加「…」），公开视图再截一次以兼容旧存档。
- `bot_action_visibility` 收紧为 `frozenset({"submit_vote", "submit_final_guess"})`：bot 的投票目标和最终猜测在结算前是隐藏信息，只广播动作类型。
- `start_guard`：房间 Agent 已开启但还没配置时拒绝开局。`run_bots_on_reconnect=True`。
- 前端：`static/games/fake_artist.js` 的画笔 / 投票 / 最终猜词提示行在 Agent 思考时显示 `🤖 名字 is thinking...`，结算得票行附带投票理由；玩家名与理由都经 `escapeFakeArtistHtml` 转义。蒙版、一次性的错误弹窗和 Retry 全部来自共享的 `static/room.js`，本游戏没有自己的 Agent 控件。资源版本 `fake_artist.js?v=app_v6`（首页加载器版本随共享清单变动，以 `static/index.html` 为准）。
- 测试：`tests/test_fake_artist_agent.py`（`FakeArtistAgentTests` 覆盖必需角色与 schema、出资人门控（门控座位不调模型直接阻塞）、真艺术家 prompt 的画法约束、简短中文理由与旧存档二次截断、画布栅格化、不可用回复与缺图阻塞、过期丢弃、倒计时暂停与恢复、投票编号映射、猜词候选与自由文本、整局推进；`FakeArtistAgentRoomTests` 用本地假 `/chat/completions` 端点跑通「房间调度 → 视觉请求 → 落笔」，并断言伪装者座位的 prompt 不含词汇、调用失败或不可用回复会阻塞房间、门控座位 0 次模型调用直接阻塞、只弹一次、点一次 Retry 就重新调用模型、Agent 不可移除；`FakeArtistAgentFrontendTests` 锁住前端契约）；`tests/test_agent_room.py::RejectedDecisionTests` 与 `tests/test_agent_runtime.py::SessionFileTests::test_forget_drops_the_decision_but_keeps_the_transcript` 锁住框架的「拒绝后不重放、一次周期一次弹窗」；`tests/test_agent_room.py::BlockedRequestTests` 与 `tests/test_agent_runtime.py::BlockedRequestTests` 锁住 blocked 请求的校验与「不调模型直接阻塞、Retry 不重复弹窗」；`tests/fake_artist_agent.browser.cjs`（注入视图，四个宽度 16 项）和 `tests/fake_artist_agent_room.browser.cjs`（真实房间 + 本机假 OpenAI 端点，四个宽度 104 项，含场景 A 调用失败、场景 B 回复不可用、场景 C 出资人门控阻塞）在无头 Chrome 里验收这条链路。

### 接入：问非所答（answerer / guesser）
- 两个可选角色（`required = False`），都带 `fallback` 回内置 bot；由房间面板的共享 Bot Agent 开关开启（不在 `GAMES_WITH_OWN_AGENT_CONTROL` 里，游戏不提供自己的 Agent 控件）。
    + `answerer`：替机器人答题座位回答本轮的秘密问题，输出 `{answer}`（1–40 字）。
    + `guesser`：替机器人猜测者把刚翻开的候选问题放进 0–4 分的空槽位，输出 `{slot, reason}`。
- 选类别、翻牌、调序、结算、轮末 / 终局确认仍走内置 bot；Agent 只接管「写回答」和「放牌」这两步语言判断。
- **出资人可见范围**：声明 `sponsor_id`。答题座位能看到秘密问题，所以 `answerer` 请求只在出资人本轮也是答题者（自己已经看得到问题）时才发起；出资人当猜测者的那一轮不出 `answerer` 请求，机器人回答回退内置规则。`guesser` 只用公开信息（匿名回答、已翻开 / 已放置的候选问题），任何出资人都可用。
- Prompt 与 context 全部由被扮演座位自己的 `get_public_view` 构造：答题者 prompt 只含秘密问题、类别、玩家名单和自己往轮的回答，不含别人本轮的回答；猜测者 prompt 只含匿名回答文本、已放置的牌、刚翻开的候选问题和空槽位，不含秘密问题、卡牌 id 和回答作者名。
- 决策键 `answer:<game_token>:<round>:<seat>`、`guess:<game_token>:<round>:<revealed_count>:<card_id>`。`game_token` 每局唯一，重开一局不会回放上一局的回答或放牌。
- 容错与并发：`agent_keeps_result_on_state_change=True`（真人可在模型思考期间提交回答），`agent_apply` 自己按 key、阶段和座位判过期。空回答、拒答用语、与问题相似度 ≥0.6、与本轮他人回答或自己往轮回答重复的回答，以及不合法槽位（不是整数、超出 0–4、槽位已占用），都回退到内置 bot；可用回答记入 `state["agent_seats"]`，Agent 放牌成功记 `state["agent_guess"]`，下一轮开始时清空。
- 展示：轮末结算的 `last_round_summary` 给回答加 `agent` 标记、给猜测者加 `guesser_agent` 标记；前端在「Who said what」回答行和猜测者名后显示 `🤖 Agent` 徽标（Explain / tooltip 锚点 `agent-tag`）。Help「上手提示」补充 Bot Agent 说明。终局逐轮明细不显示徽标。
- `bot_action_visibility` 收紧为 `frozenset({"submit_answer"})`：机器人回答在所有人提交前是隐藏信息，只广播动作类型。
- `start_guard`：房间 Agent 已开启但还没配置时拒绝开局。`run_bots_on_reconnect=True`。
- 资源版本 `dumb_questions.js?v=7`、`dumb_questions.css?v=5`；首页加载器 `game_assets.js` 版本同步上调（当前 `v=775`，与同一批其他游戏改动共用）。
- 测试：`tests/test_dumb_questions.py`（`DumbQuestionsAgentTests` 覆盖角色声明与 schema、出资人门控、prompt 隐私、决策键、过期 / 回退、结算标记、bot 事件脱敏、前端契约；`DumbQuestionsAgentRoomTests` 用本地假 `/chat/completions` 端点跑通「房间调度 → 写入回答 / 放牌」，并断言凭据不进 session）、`tests/dumb_questions_agent.browser.cjs`（两名真人 + 一个机器人 + 本地假模型端点，320 / 390 / 1024 / 1440 四个宽度验收两种徽标、tooltip 与 Explain）。
