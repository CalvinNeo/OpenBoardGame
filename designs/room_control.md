# Room Control 板块设计

## Hide 功能

支持 Hide 功能，RC 被 Hide 时，会展示为“特殊形式”：
+ 仅对手机端：会以一个窄横条的形式 Dock 在最上方。点击横条，会展开 RC。
+ 仅对电脑端：会以一个小方块形式 Dock 在上下左右的某个边缘。可以拖动 Dock 上的 Handle 让小方块 Dock 到其他地方。点击小方块，会展开 RC。
+ 手机端和电脑端的“特殊形式”上都保留设置按钮；仅在当前游戏提供可用 Explain 时显示其真实按钮，不显示无功能的 Explain 占位图标，也不为其预留空白。展开、收起及切换屏幕宽度时始终只保留一个可用 Explain 入口。
+ 无论是 Show 和 Hide 状态，RC 都始终位于最上层，但是 RC 自己触发的弹窗（如 Select Game、Log）还是要比 RC 更上层。都是半透明的。
+ 当游戏开始的时候，会自动 Hide RC。

## Reconnect 与房间身份

- 房间列表统一使用一个 Enter 按钮：已有凭证时重连，无凭证时加入大厅，载入存档时进入选座流程。不再单独显示 Join、Join Ready 或列表内的 Reconnect 图标。
- Rooms 标题右侧提供 `auto ready` checkbox，无本地记录时默认勾选。勾选和取消勾选都通过 `localStorage` 的 `openboardgame:auto_ready` 保存在当前浏览器，刷新或重新打开页面后恢复选择，已有的关闭偏好不会被默认值覆盖。勾选后通过 Enter、房间 ID 或选座进入大厅会自动准备；关闭不会取消当前准备状态，也不会立即修改房间。页面刷新与自动重连不改变手动准备状态。
- 顶部 Reconnect 连接当前显示的房间；列表中的 Enter 连接该条目对应的房间。已结束但仍存在且保留本人座位的房间同样可重连，不自动跳转到最新一局。
- 切换房间仅切换当前连接，保留其他房间的座位与游戏状态；同一连接同时只操作一个房间。
- 浏览器连接、刷新列表或收到列表更新时，通过私有 `room:list` 请求提交已有 `player_id` / `reconnect_token`。服务器只为匹配的现存非 Bot 座位返回 `room_auth`，不按姓名授权、不更改连接状态、不公开广播密钥。
- Reopen 会保留原玩家身份。离线玩家即使只保存了旧房间凭证，也能发现新房间的重连资格；发现凭证不会改变当前房间、最后选择的房间或玩家名称。
- Access key 导入先恢复可访问房间；指定房间时只尝试该房间，没有资格则提示错误。退出、取消导入或断开连接后忽略旧请求，避免迟到的响应恢复身份。

## 房间操作

- 版本、模式、扩展、市场类型等开局配置放在 Room 的游戏配置卡中，不能放在游戏主板内。也允许 Start 后先进入独立设置界面，确认后才进入实际游戏。游戏内合法决策不受此限制。
- 拉斯维加斯、骰子街、为了北境森林、糟了个糕的配置由各游戏懒加载模板填入 Room 的空挂载点；仅对应游戏的 lobby 显示，开局、离房及切换到其他游戏后隐藏，继续使用既有 Start 配置载荷。
- Start 使用加宽按钮并显示 `▶️ Start`，保留原有可用条件和启动中反馈。
- Leave Room 先打开二次确认框，只有确认才发送离房请求和清理当前房间状态。Cancel、点击遮罩或 Escape 均取消离房并恢复焦点；确认框支持键盘焦点循环，默认聚焦 Cancel。确认期间若房间已切换，不得退出新的房间。

### 2026-11-23 开局配置迁移验收

- 修改文件：`DEV_GUIDE.md`、本文件、`designs/task113.md`、`designs/task200.md`、`designs/task197.md`、`designs/task198.md`；`static/index.html`、`static/game_assets.js`；`static/games/las_vegas.html`、`static/games/las_vegas.js`、`static/games/machi_koro.html`、`static/games/machi_koro.js`、`static/games/for_northwood.html`、`static/games/for_northwood.js`、`static/games/thats_life.html`、`static/games/thats_life.js`；`tests/game_setup_location.browser.cjs`、`tests/las_vegas_royale.browser.cjs`、`tests/machi_koro.browser.cjs`。保留工作区已有的其他改动，未改规则、AI 或公共 CSS。
- Chrome 320 / 390 / 1024 / 1440px 检查四款游戏的 Room 配置并目视复核截图，无配置内容溢出或整页横向滚动；白骰 checkbox 与说明保持同行。截图位于忽略目录 `tmp/game-setup-location/`。
- 新增 `game_setup_location` 浏览器回归通过：空挂载点、懒加载、主板不含配置、Ready 保留、切房隐藏与返回、实际 Start 载荷、开局隐藏、刷新重连、离房隐藏、五人白骰限制。修复骰子街在跨身份重连后配置控件一直禁用的问题。
- 四款既有浏览器脚本 `las_vegas_royale`、`machi_koro`、`for_northwood`、`thats_life` 全部通过，覆盖局内布局及 Help / Explain / Escape、触摸和轮末暂停。前端样式／Help 契约共 13 项、相关 JS 语法及 `git diff --check` 通过。UI-only 未跑游戏逻辑或全量套件。
- 三款 stub smoke 通过；`thats_life` 因通用 harness 未提供共享 `obgCreateHelp` 失败，HEAD 原版可复现相同错误，真实浏览器完整通过。已通过本次涉及的 DEV_GUIDE 布局与交互验收，无新增 UI 例外，但不能宣称全部检查完全通过。实体 iOS / Android、Windows 字体未实测。

### 2026-11-23 UI 验收记录

- 实现文件：`static/index.html`、`static/room.js`、`static/style.css`；设计说明更新在本文件。
- 新增回归：`tests/room_entry_controls.browser.cjs`；同步更新 `tests/room_reconnect.browser.cjs`、`tests/room_access_key.browser.cjs`、`tests/game_assets.browser.cjs`，以及 `tests/deception.browser.cjs`、`tests/moshimo_yusha.browser.cjs`、`tests/no_thanks.browser.cjs`、`tests/terra_nova.browser.cjs`、`tests/the_mind.browser.cjs`、`tests/word_sync.browser.cjs` 的离房确认步骤。
- Chrome 桌面 / 触摸上下文检查 320、390、1024、1440px：RC 与确认框截图人工查看通过，按钮无重叠、无容器溢出或页面横向滚动，auto ready 紧邻 Rooms，Start 加宽。
- 浏览器回归通过：`room_entry_controls`、`room_reconnect`、`room_access_key`、`room_controls_drawer`。覆盖新加入、凭证重连、房间 ID、自动准备偏好持久化、刷新保留手动准备状态、取消/遮罩/Escape、焦点循环、确认期间切换房间、确认离房、抽屉与 Explain/弹窗层级。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract` 的 13 项检查、全部改动 JS 的 `node --check` 与 `git diff --check` 通过。
- 验收缺口：`tests/game_assets.browser.cjs:50` 的既有首页脚本白名单只允许 `shared.js`，但本次改动前首页已包含 `shared_help.js` 与 `shared_effects.js`，因此该测试在后续资源加载检查前失败；本次未修改该无关断言。上述六个游戏回归仅更新确认步骤并检查语法，未完整重跑；选座后的自动准备未单独做端到端检查，未检查实体移动设备。不能宣称 DEV_GUIDE.md 全部验收完成。
- 默认准备偏好补充：修改 `static/room.js`、`static/index.html`、`tests/room_entry_controls.browser.cjs`、`tests/room_access_key.browser.cjs` 和本文件。无记录默认勾选，保留已保存的关闭状态；开关两种选择均验证 localStorage、刷新恢复与同浏览器重新打开页面恢复。
- 补充验证通过：`room_entry_controls`、`room_access_key` 浏览器回归，320、390、1024、1440px 布局断言与截图人工检查，13 项前端样式/Help 合约、改动 JS 语法与 `git diff --check`。本轮未重跑资源加载与各游戏完整回归，保留上述验收缺口，不宣称 DEV_GUIDE.md 全项验收完成。

## Settings

- `Disable double-tap zoom`：默认勾选，保存在 `openboardgame:disable_double_tap_zoom`。通过 `touch-action: manipulation` 去掉双击缩放，保留滚动与双指缩放。
- `Disable auto-zoom when typing`：默认勾选，保存在 `openboardgame:disable_input_zoom`。iOS Safari 聚焦字号小于 16px 的文本框时会自动放大页面；勾选后 `static/room.js` 只把当前被触摸或聚焦的 `input` / `textarea` / `select` 临时提升到 16px（`html.disable-input-zoom .input-zoom-guard`），失焦后恢复，取消勾选即回到系统默认行为。checkbox、radio、按钮等非文本输入不受影响。
- `Play a sound on my turn`：默认关闭，保存在 `openboardgame:turn_sound`，轮到自己可行动时播放短提示音。
- Settings 内的说明文字保持一屏可读的短句；偏好都保存在当前浏览器。

### Game settings（每款游戏的开局配置）

- 每款游戏的开局配置（模式、版本、难度、回合数等）都保存在当前浏览器，统一在 `static/room.js` 里实现，不改动各游戏脚本。
  - 存储键 `openboardgame:game_settings`，结构为 `{ "<game_id>": { "config": {...}, "updated_at": <ms> } }`。
  - 保存时机：本机浏览器实际发出的 `room:create` / `room:start`（含 `the_crew:restart`）载荷里的 `config`，在服务端确认开局（收到该房间 `status === "in_game"` 的 `room:state`）后写入；生效配置 = 建房配置合并开局配置。
  - 只保存纯 JSON 值。`seed` 等每次都应重新随机的字段、任何看起来像凭据的键都会被剔除；单个游戏最多 16 KB、最多保留 400 款。
  - 复用时机：从 Select Game 建房（`createRoomForGame`）且本次没有在建房向导里现选配置时，已保存的配置随 `room:create` 发给服务端，由服务端按该游戏的 `config_schema` 校验后写入 `room.game_config`。
  - 建房向导里现选的配置（掼蛋、The Crew、Forest Shuffle、CATAN: Starfarers）优先于已保存配置；这四个向导会用上次的选择预选（Bot 思考设置、版本、语言）。
  - 校验失败自愈：带已保存配置建房被服务端拒绝（错误形如 `config... invalid`）时，丢弃该游戏的本地记录并用默认配置重试一次，同时给出提示。
  - 界面回填：大厅里没有从 `state.game_config` 同步控件的游戏，会把已保存的值填进 Room 配置卡里「控件 id 与配置键唯一匹配且控件可用」的控件，并派发 `input` / `change`。每个房间最多尝试三次，玩家一旦动过配置卡就不再覆盖；只有房间的 `game_config` 与已保存配置完全一致时才回填，所以不会改动别人配置的房间。
  - 配置控件可以用 `data-config-key="<config key>"` 显式声明对应的配置键。
- 不纳入游戏设置的内容：`seed` 等易变字段、Agent 凭据、房间凭证、玩家身份、游玩历史。
- 限制：加入别人创建的房间不会套用本机设置；玩家在大厅改过配置后离开、没有开局的话不会保存；设置只存在本机浏览器，不随房间、存档或身份同步。

### Backup & restore

- Settings 里的备份区用同一对 Copy backup / Paste & import 按钮覆盖：收藏、每款游戏的设置、通用偏好（双击缩放、输入缩放、轮次提示音、自动准备、Select Game 的排序与筛选）和 Agent 设置。格式：

```json
{
  "type": "openboardgame:settings",
  "version": 1,
  "game_ids": ["azul", "cabo"],
  "preferences": {
    "disable_double_tap_zoom": true,
    "disable_input_zoom": true,
    "turn_sound": false,
    "auto_ready": true,
    "game_sort": "alpha",
    "game_sort_reverse": false,
    "game_filters": { "players": "", "favorites_only": false, "tag_ids": [] }
  },
  "game_settings": { "kariba": { "config": { "rounds": 3, "open_draw": true } } },
  "agent": { "url": "https://api.example.com/v1", "api_key": "...", "model": "...", "effort": "" }
}
```

- 导入仍接受旧的 `openboardgame:favorites` v1（只有收藏）。收藏按并集合并；`game_settings` 按游戏覆盖；`preferences` 只覆盖备份里出现的键；`agent` 覆盖本机设置。任一段格式非法时整体拒绝，不修改现有数据；空配置项会被忽略。
- `Clear game settings` 需要点两次确认，清空所有已保存的游戏设置。

### 2026-12-23 游戏设置本地保存与备份恢复验收

- 改动文件：`static/room.js`、`static/index.html`、`static/style.css`、`static/games/guandan.js`、`static/games/the_crew.js`、`static/game_assets.js`、`tests/test_game_picker_contract.py`、`tests/game_favorites.browser.cjs`、`tests/game_settings.browser.cjs`、`designs/room_control.md`、`designs/tag_favorite.md`。未改服务端。
- 通过：
  - `python -m unittest tests.test_game_picker_contract tests.test_frontend_style_assets tests.test_help_contract`：35 项通过、10 项按环境跳过。
  - 改动脚本的 `node --check` 与 `git diff --check`。
  - `tests/game_settings.browser.cjs`：开局后保存、新房间复用、大厅控件回填、玩家编辑后不再覆盖、建房向导现选配置优先、四个向导预选上次选择（Forest Shuffle 与 CATAN: Starfarers 校验语言 / 布局预选；The Crew 与掼蛋还校验预选后真正建房的 `game_config`）、Copy backup 内容、Paste & import 恢复、非法备份整体拒绝、旧 `openboardgame:favorites` 仍可导入、`seed` 与凭据剔除、Clear 两次确认、刷新后仍在。
  - `tests/game_favorites.browser.cjs`（320 / 390 / 1024 / 1440px、存储不可用回退、HTTP 粘贴）、`tests/game_setup_location.browser.cjs`、`tests/room_entry_controls.browser.cjs`、`tests/forest_shuffle.browser.cjs`（137/137）、`tests/machi_koro.browser.cjs`、`tests/for_northwood.browser.cjs`、`tests/thats_life.browser.cjs`。
  - Settings 备份区在 320 / 390 / 1024 / 1440px 的自动布局断言与截图人工检查；控件不重叠、无整页横向滚动。
- 既有失败（用 `git archive HEAD` 的基线副本复现相同错误，未作无关修复）：
  - `tests/the_crew.browser.cjs:98`：桌面宽度下 Room Control 初始折叠，`#startBtn` 不可见；用先展开 Room Control 的副本可跑完建房、任务选择、多人 + bot、重开、重连，只剩 `:222` 的 Help 文案断言 `/96/` 不匹配。
  - `tests/game_assets.browser.cjs:50`：首页公共脚本白名单未包含已有的 `shared_help.js` / `shared_effects.js`。
  - `tests/room_controls.browser.cjs:67`：等待已不存在的 `#downloadMemoriesBtn`。
  - `tests/las_vegas_royale.browser.cjs:278`：「leaving closes Hint」断言失败（需 `PYTHON=python3` 才能启动）。
- 未检查项：实体 iOS / Android / Windows；除已验证游戏外的各游戏配置控件回填（只验证了通用逻辑）；加入他人房间的场景按设计不套用本机设置，未做端到端检查；未运行全量 Python 游戏逻辑测试（本次未改 Python 服务端与规则）。不宣称全项目验收完成。

## Select Game

- 顶部提供搜索（名称 / 中文名 / game_id / 标签）、Filters 菜单和 Sort 排序。Filters 内统一包含 Players 人数、Favor（仅收藏）和 Types 标签多选，显示已启用的人数、收藏和类型标签总数；所有筛选条件取交集。菜单桌面端最大宽度 560px，手机端占满控件区域可用宽度，类型标签按三列排列。
- Players、Favor、Types 选择在当前浏览器本地记忆，关闭重开、刷新及重新进入页面时恢复，取消选择同样保存；与玩家身份无关。搜索词不保存，Filters 展开状态不保存。
- 每款游戏右侧的 ☆ / ★ 独立切换本地收藏，不触发游戏选择或建房；收藏与玩家身份无关，改名或退出登录不清除。Settings 的 Favorite games 将 JSON 备份复制到剪贴板，或从剪贴板粘贴并合并导入，不使用文件。格式与安全限制见 `designs/tag_favorite.md`。
- 游戏列表的 Grid 行顶部对齐；手机端列表仍占满剩余空间并独立滚动，但搜索或筛选后只有少量结果时，不得把条目拉高来填满列表。
- Players 支持 1-10 的精确人数，另有 `11+`：匹配所有仍能容纳 11 人及以上的游戏，即 `max_players >= 11` 或 `supported_player_counts` 中存在 `>= 11` 的取值，而不是恰好 11 人。精确人数仍按原有语义匹配。
- Sort 选项依次为 Played（当前浏览器记录的最后游玩顺序）、Updated（游戏代码最近一次改动）、Development（开发顺序）、Alphabet、Weight。Played 默认最近游玩优先；Updated、Development 从早到晚排列，字母和重度按升序排列。Played 使用 localStorage 中最近 50 款游戏各自最后一次进入已开局游戏的顺序，不是首次游玩时间；仅创建房间、停留大厅、仍在初始化或查看已结束房间不更新记录，重复游玩同款游戏移到最前且不重复，未记录的游戏默认放在已记录游戏之后并按名称排列。沿用既有本地历史，不清空，也无法追溯区分旧记录中的大厅访问和实际游玩。Development 使用目录中的 `dev_order`，缺失值默认排在最后，同值按名称排列。Sort 标题旁的 Reverse 复选框反转完整排序结果。排序方式与 Reverse 状态分别保存在 localStorage，关闭重开、刷新及重新进入页面时恢复；无偏好时仍默认 Alphabet。旧 Weight Asc / Weight Desc 偏好迁移为 Weight 与对应 Reverse 状态，已有 Played / Updated / Development 偏好继续生效。
- Updated 依赖 `game/updated_at.json`，由 `python scripts/gen_dev_order.py` 与 dev order 一同生成：取该游戏主模块、同前缀的 `_ai` / `_data` 等模块、`static/games/<game_id>.*` 以及 `game/assets`、`assets`、`static/assets` 下同名资源最后一次 git 提交时间；尚未提交的新文件回退到文件修改时间。`/api/games` 通过 `updated_at` 字段下发，缺失该字段的游戏默认排在最后，勾选 Reverse 后随完整列表反转。
- 新增或调整排序选项时，同步更新 `static/index.html` 的 `<option>`、`static/room.js` 的 `GAME_SORT_KEYS` 与 `sortGames` 分支；`tests/test_game_picker_contract.py` 会检查三者一致，`tests/test_game_updated_at.py` 会检查元数据覆盖所有已注册游戏。

### 2026-12-03 Select Game 按需目录与缓存

- 首页预加载与选择器统一请求 `/api/games?compact=true`，仅包含名称、中译名、人数、策略 AI 标记、排序及标签元数据。每款游戏只携带标签 ID，标签说明在顶层字典中传输一次，客户端还原现有筛选结构；不下载各游戏规则、配置 schema、图片、模板或独立脚本。原 `/api/games` 列表格式保持兼容。
- 移除每次打开时清空目录的行为；预加载、打开、搜索、筛选和排序共用内存缓存与进行中的请求。目录缓存五分钟，过期后先展示已有列表、再后台更新；更新失败保留可用列表，首次失败仍显示 Retry。标签筛选按钮只在目录更新后重建。公共目录允许浏览器缓存五分钟，后续页面可复用响应。
- 当前 152 款游戏实测 JSON 从 63,084 bytes 降为 31,807 bytes（减少 49.6%）；gzip 从 7,784 bytes 降为 7,270 bytes。主要交互收益是预加载与首次打开只发一次请求，五分钟内重开、筛选、排序不再等待网络，而不是把未压缩比例等同于传输提速。
- 修改文件：`app.py`、`static/room.js`、`static/index.html`、`tests/test_game_catalog.py`、`tests/test_game_picker_contract.py`、`tests/game_catalog.browser.cjs`、`tests/game_sort.browser.cjs`、`tests/room_controls.browser.cjs`、本文件。保留已有 Kumata、资源清单和其他本地改动，未提交或部署。
- Chrome 桌面 / 触摸上下文检查 320、390、1024、1440px：真实目录四档截图目视复核，无新增重叠或横向溢出；原有长英文名省略与完整 title 保持不变。目录、五种排序和收藏浏览器回归通过，覆盖搜索、筛选、Reverse、Escape、重开、存储恢复、离线缓存、后台更新及失败 Retry。新页面实测使用 HTTP 缓存，不重复下载；选中 Cabo 后才加载其独立资源，不加载其他游戏资源。
- 112 项相关 Python 房间 / 合约 / 目录 / 元数据测试通过，修改脚本语法、目录解析非法响应检查和 `git diff --check` 通过。另发现原有 `test_game_tags` 缺少 Marrakech 标签映射，`game_assets.browser.cjs` 仍只允许一个公共脚本、未计入已有 `shared_help.js` / `shared_effects.js`，以及 `room_controls.browser.cjs` 等待已不存在的 `#downloadMemoriesBtn`；未作无关修复。
- 全量 `python3 -m unittest` 运行 5,475 项，记录 15 个失败（含子测试），涉及 Ark Nova 的旧前端断言和地图生成物、Bomb Busters 第 45 关、Marrakech 标签映射、Halli Galli 翻牌 / 按铃；本次未修改这些规则、资源或断言。日志保存在忽略目录 `tmp/game-catalog/unittest.log`，未为本次性能优化扩展无关修复。
- 本次相关布局与交互检查通过；不宣称全项目完全验收。未实测实体 iOS / Android / Windows，其余游戏完整端到端流程未覆盖。现有非热重载服务器需重启后才能启用精简响应；新前端兼容旧列表格式，不主动重启现存房间服务。

### 2026-12-01 Sort UI 验收记录

- 修改文件：`static/index.html`、`static/room.js`、`static/style.css`、本文件、`tests/test_game_picker_contract.py`、`tests/game_sort.browser.cjs`、`tests/game_favorites.browser.cjs`、`tests/game_ai_catalog.browser.cjs`、`tests/in_a_grove_ai.browser.cjs`、`tests/kobayakawa_ai.browser.cjs`。保留原有 Kumata 及首页资源清单版本改动。
- Chrome 桌面 / 触摸上下文检查 320、390、1024、1440px：Sort 与 Reverse 同行，复选框紧邻文字，无重叠或横向溢出，四档截图人工检查通过。
- `game_sort` 浏览器回归通过：四种排序及完整反转、同值与缺失元数据、标签点击、触摸、Space、搜索 / 人数筛选、Escape、关闭重开、刷新、新页面恢复、旧 Weight 偏好迁移、失效排序回退；`game_favorites` 浏览器回归通过：收藏、筛选记忆、存储回退、剪贴板导入和相关布局。
- 26 项游戏选择器 / 前端样式 / Help 合约、修改脚本的 `node --check`、`git diff --check` 通过。本次相关 DEV_GUIDE 布局与交互验收通过，无新增 UI 例外。
- 未检查项：实体 iOS / Android / Windows，以及其余游戏完整端到端流程。`game_ai_catalog`、`in_a_grove_ai`、`kobayakawa_ai` 仅同步排序控件并检查语法，未完整重跑；UI-only 修改未运行全量游戏逻辑测试，不宣称全项目验收完成。

### 2026-12-01 Development Order 补充验收

- 修改文件：`static/index.html`、`static/room.js`、`static/style.css`、`tests/test_game_picker_contract.py`、`tests/game_sort.browser.cjs`、本文件。保留其他已有文件与改动。
- 恢复 Development Order，放在 Recent Updated 与 Weight 之间，支持开发顺序升序、Reverse 完整反转和本地偏好恢复。加宽桌面与手机排序列，确保完整显示 Development Order。
- Chrome 桌面 / 触摸上下文覆盖 320、390、1024、1440px；四档截图人工检查通过，长选项文字、Sort 和 Reverse 无截断、重叠或横向溢出。
- 26 项选择器 / 样式 / Help 合约、`game_sort` 浏览器回归、修改脚本语法与 `git diff --check` 通过。排序回归覆盖五种排序、正反向、同值与缺失元数据、键盘 / 触摸、筛选、Escape、关闭重开、刷新、新页面和已有 Development Order 偏好恢复。
- 本次相关 DEV_GUIDE 布局与交互要求通过，无新增例外；未实测实体 iOS / Android / Windows，未运行全量游戏逻辑测试，不宣称全项目验收完成。

### 2026-12-01 排序名称与时间方向调整

- 修改文件：`static/index.html`、`static/room.js`、`tests/test_game_picker_contract.py`、`tests/game_sort.browser.cjs`、`tests/room_controls.browser.cjs`、本文件。保留其他本地文件，不提交或部署。
- 菜单顺序统一为 Played、Updated、Development、Alphabet、Weight；前三种按时间或开发顺序从早到晚排列，Reverse 仍反转完整列表，沿用已有存储键和偏好。
- 27 项选择器 / 样式 / Help 合约、`game_sort` 浏览器回归、修改脚本语法、`git diff --check` 通过。浏览器检查五种排序的正反向、缺失值、标签点击 / 触摸 / Space、搜索 / 人数筛选、Escape、关闭重开 / 刷新 / 新页面恢复、旧偏好兼容。
- Chrome 桌面 / 触摸上下文覆盖 320、390、1024、1440px，四档截图人工检查通过，名称完整、控件同行，无重叠或横向溢出。本次相关 DEV_GUIDE 布局与交互要求通过，无新增例外。
- 未检查项：实体 iOS / Android / Windows、全量游戏逻辑和 `room_controls` 完整浏览器流程；后者已同步最早更新优先断言并检查语法。本轮未部署服务器。

### Played 最近游玩排序修复验收

- 修改文件：`static/room.js`、`static/index.html`、`tests/test_game_picker_contract.py`、`tests/game_sort.browser.cjs`、本文件。保留工作区其他已有改动，不提交或部署。
- Played 默认按最近游玩优先，其他排序和已保存的 Reverse 偏好保持不变。移除发起建房请求时的预先记录，仅收到已开局且初始化完成的房间状态时更新历史；大厅、初始化中和已结束房间不更新。既有本地历史保留，旧记录无法追溯区分实际游玩和大厅访问。
- Chrome 桌面 / 触摸上下文覆盖 320、390、1024、1440px；四档截图人工检查通过，Sort / Reverse 保持同行，游戏列表及控件无重叠、溢出或页面横向滚动。截图位于忽略目录 `tmp/game-sort/`。
- `game_sort` 浏览器回归通过：五种排序与完整反转、标签点击 / 触摸 / Space、搜索 / 人数筛选、Escape、关闭重开 / 刷新 / 新页面恢复、旧排序偏好兼容；新增覆盖建房请求与非游戏状态不记历史、实际开局置顶、同款重复游玩去重和 Played 历史持久化。
- 30 项选择器 / 前端样式 / Help 合约、修改脚本的 `node --check` 和 `git diff --check` 通过。本次相关 DEV_GUIDE 布局与交互要求通过，无新增 UI 例外。
- 未实测实体 iOS / Android / Windows、真实多房间开局 / 重连的完整端到端流程及全项目游戏逻辑；记录时机回归使用真实 Socket.IO 监听器与模拟房间状态，不宣称全项目验收完成。
