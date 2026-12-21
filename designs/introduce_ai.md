# 接入 Agent（人读版本）

要点：
- 不在服务器中配置 Agent 相关凭据。
- 每个玩家可以在自己的设置面板中配置 Agent，例如配置 sk、url、允许使用的模型和推理强度等（其中的"允许使用的模型"输入框已于 2026-12-21 移除，原因见下文"前端"一节）。这些保存在用户的本地设备中。这个配置是被 Copy backup 和 Paste & import 按钮感知的，导出导入的时候用明文就行。
- 对于支持 Agent 的游戏，玩家在创建房间的时候，可以在 Room 界面选择使用自己配置的 Agent。
- 用户的 Agent 配置通过 HTTPS/WSS 传给服务器，用于该房间的游玩，但不随房间状态保存。即 save 文件中无法看到用户的 Agent 配置，并且房间被销毁后，这些配置在内存中也会被销毁。不考虑服务器内 Agent 信息的安全。
- 如果用户选择了 Auto save，则当前游戏涉及的 session 需要被保存到 .data/$room_id 下面的一个专门的文件夹中。这个 session 应该尽量简洁，以文本文件的形式保存，只包含足够用来 restore 之后重新跑的信息即可。重跑需要新的房主（Restore 出这个房间的人）提供自己的 Agent 凭据，并且需要通知新的 Agent 包括 room_id 的变动等事宜。
- 如果添加进入的 Agent 并不是必要的，则 Restore 的时候，允许移除 Agent。覆盖场景包括：
    + 依赖 Agent 进行判定 -> fallback 到基于规则的判定。
    + 依赖 Agent 实现的 AI bot -> fallback 到普通 AI bot 策略。
- harness 使用 OpenAI 兼容的 HTTP 接口直连（`/chat/completions`），不依赖 codex CLI。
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
- 框架已落地。**已接入的游戏是「胆敢造词」和「独家暗语」**（房间设置里选择「玩家投票」或「Agent 判定」）**以及「截码战」**（大厅配置卡打开 Bot Agent 后，机器人队友的解码与拦截交给 Agent）**和「犯罪现场」**（大厅配置卡打开 Bot Agent 后，机器人座位的发言、指认与法医标记交给 Agent）。游戏通过 `SERVER_HOOKS` 的 `agent_roles` / `agent_rules` / `agent_request` / `agent_apply` 接入；未声明的游戏，房间不会出现 Agent 开关。
- `agent_request` 可以额外声明第三个参数 `sponsor_id`（提供本房间 Agent 凭据的玩家 id）。`app.py` 只在钩子声明了这个参数时才传入，旧的二元钩子保持兼容。声明它的游戏必须保证 prompt 里只出现该座位本来就能看到的信息。
- **瞎掰王（`nine_upper`）也已接入**：Agent 替机器人座位里的瞎掰人写假释义，由房间面板里的共享 Bot Agent 开关开启（瞎掰王自身不提供大厅 Agent 控件），详见下文"接入：瞎掰王（bluffer）"。
- 房间可在 lobby 里通过 `agent:enable` 开启或关闭 Agent（只有声明了角色的游戏可用），不再要求建房时就带上 `agent_enabled`。游戏自己的设置卡在玩家选择 Agent 相关选项时调用它。
- **没有全局开关**（2026-12-21 移除 Room Control 里的 "use my Agent"）：新房间默认不开 Agent，是否启用只在每个游戏的房间面板里决定。
- `game/server_hooks.py` 对 `game.agent_runtime` 只做类型检查导入和惰性导入（声明了角色时才导入），这样只捕获固定模块集的隔离运行时（如 guandan benchmark）不受影响。
- `/api/games` 每项带 `supports_agent`，房间状态 `room:state.agent` 给出 `supported / enabled / configured / sponsor_player_id / restored / restore_locked / removable / roles / blocked`，其中不含 URL、模型和凭据。

### Harness 与传输
- harness 是 OpenAI 兼容的 HTTP 直连（`POST {url}/chat/completions`，标准库 urllib），不使用 codex CLI。
- "加密传给服务器"只靠 HTTPS/WSS：服务端内存中持明文，不落盘、不进 `game_state` / `game_config` / 任何 emit 与日志。`http://` 只允许 localhost。
- 错误分类：auth / rate_limit / server / timeout / network / bad_request / invalid_output / not_allowed / missing_config；错误信息脱敏。

### Session、存档与重跑
- Auto save 时，每个角色的 session 写到 `.data/<room_id>/agent_sessions/<role>.json`（只含决策记录和紧凑 transcript）。房间销毁时保留这部分内容。
- `room:load` 时把源房间的 session 目录整体拷到新房间目录，之后只读写新房间目录。
- 重跑由 Restore 的人提供凭据：服务端在 `room:load_result` 里把 `agent_restore_token` 只发给读档者，`agent:configure` 必须带上它；其他玩家会被拒绝。已配置后只有出资人可以覆盖。
- "通知 Agent room_id 变动"由运行时处理：重跑时在 prompt 里附上恢复说明（源房间号、恢复点），不把 room_id 拼进业务 prompt。
- 同一决策（`request.key`）已记录过就直接回放，不再调用模型，保证重试与读档幂等。

### 失败、阻塞与蒙版
- 调用失败先做有界重试（角色 `max_retries` 默认 2；auth / 请求错误不重试），仍失败则每个故障周期只弹一次 `agent:error`。
- 之后房间停在 Agent 行动上：拒绝 `game:action`、停止 bot、冻结计时器；前端在游戏面板上覆蒙版，只提供 Retry。
- 回复过期（人类在 Agent 思考期间提交动作导致 `state_version` 变化），或失败发生在一个已过期的请求上（当前 `agent_request` 的 key 已不同）时，**不阻塞房间**：runner 丢弃这次结果并重新调用 `_maybe_run_automata`，让等待中的 bot 接手。2026-12-21 修复前，丢弃路径直接返回，而 bot 在 Agent 在途时被跳过，房间会冻结（线上 47 的房间 481701 即此情况）。
- Retry 时若房间尚未配置，前端先发 `agent:configure`（带本机设置与 restore token），再发 `agent:retry`。
- Remove 只在"读档房间 + 缺配置 + 所有角色可移除"时出现，此时用角色的 `fallback` 降级。

### 清理
- 销毁路径（`room:delete`、`room:cleanup_empty`、大厅空房清理、reopen 旧房、shutdown）统一调用 `_destroy_room_agents`：取消在途任务、清空内存凭据与 session、删除 `tmp/agent_rooms/<room_id>`。
- 全员离线时不发起新的 Agent 调用（对所有游戏生效，不区分是否回合制）。

### 前端
- 本地存储：`openboardgame:agent_config`、`openboardgame:agent_restore_tokens`（旧的 `openboardgame:agent_use` 已不再读写）。
- 设置面板的 Copy backup 会带上 `agent`（含明文 API key，界面已明示）；Paste & import 时覆盖本机 Agent 设置。
- 房间面板的配置区有一行共享的 Bot Agent 开关（`roomAgentConfigBox`）：房间处于 lobby、该游戏声明了 Agent 角色、且游戏没有自己的 Agent 控件时显示，没有本地配置时禁用。已经自带控件的游戏（截码战、犯罪现场的开关行，胆敢造词、独家暗语、血染钟楼的模式选择）在 `static/room.js` 的 `GAMES_WITH_OWN_AGENT_CONTROL` 里登记，共享行对它们隐藏，避免一个房间出现两个开关。
- `window.obgRoomAgent` 给游戏设置卡提供 `hasLocalConfig()` / `openSettings()` / `setEnabled(enabled)`；本机 Agent 设置变化后会回调 `window.obgOnAgentSettingsChanged`。
- 设置面板的 Agent 区块没有 Save / Clear 按钮：表单每次编辑都会自动校验并写入本地（防抖 350ms，关闭 Settings 或按 Escape 时立即落盘）。未填完或校验不通过时保留上一次有效配置并在状态行提示；字段全部清空即移除本地配置（等同原来的 Clear）。
- 设置面板没有 Allowed models 字段：运行时只调用 Model，原白名单只会拦截保存，已移除。服务端 `AgentConfig.allowed_models` 保持为可选字段（默认空、不传即可），旧备份里带着它也能继续导入。

### 第一个接入：胆敢造词（judge）
- 角色 `judge` 是必需角色，没有 fallback：选择 Agent 判定后不会退回玩家投票。调用失败时房间阻塞，游戏面板显示蒙版，只提供 Retry。
- 词句是否来自桌面、字数是否达标仍由服务端校验；Agent 只判断词句本身是不是一句成立的汉语，返回 `{valid, reason}`，理由随结算与历史一起下发。
- 裁判标准取中间档：现成常见词句（常见词语、成语、俗语、惯用语、固定搭配的短语或耳熟能详的短句）成立；结构完整、搭配自然、意思明确的正常句子也成立，哪怕是用桌上的字临时拼出来的（正例「你说旧车好」「你说旧车好慢」）。只是把字硬凑在一起、语序错乱、只有语法骨架而意思荒诞的组合不成立（反例「男在国里」「鸟在肉里」）。语法骨架成立不等于成立，拿不准时倾向于成立。理由要求以「成立：」或「不成立：」开头。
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
- `start_guard`：房间 Agent 已开启但还没配置时拒绝开局。
- 前端：大厅 Deception 配置卡新增「Bot Agent」开关和状态提示（模板在 `static/games/deception.html`）。资源版本 `deception.js?v=3_h4`、`deception.html?v=3_h4`，首页加载器 `game_assets.js?v=730`。
- 测试：`tests/test_deception_agent.py` 覆盖角色声明、出资人可见范围、每座每阶段一次调用、记忆、非法回复回退、过期／重放、内置 bot 不再抢指控、反转顺序、start_guard，以及房间级 Agent 与内置 bot 交替推进。
