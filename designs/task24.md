# Game Design Document: Cyber-Pictures (Web Edition)

## 1. 游戏概述 (Game Overview)
**Cyber-Pictures** 是一款基于经典桌游机制改编的多人在线网页游戏。
* **核心体验**：玩家利用系统分配的**受限数字工具**（如像素点、字符、简单的线条）来重构一张复杂的照片，并猜测其他玩家的作品对应哪张照片。
* **平台**：Web (Desktop/Mobile)。
* **人数**：3 - 5 人。
* **时长**：约 15-20 分钟 (固定 5 轮)。

---

## 2. 游戏核心资产 (Core Assets)

### 2.1 图片矩阵 (The Matrix)
* **结构**：4行 x 4列 的网格。
* **坐标体系**：
    * 行：A, B, C, D
    * 列：1, 2, 3, 4
* **内容生成 (Content Generation)**：
    * **本地资源库**：系统依赖于服务器本地目录 `.cyber_pictures`（由 Python 脚本预先下载填充）。
    * **加载逻辑**：
        1.  游戏服务启动时，扫描 `.cyber_pictures` 文件夹下的所有图片文件（.jpg/.png）。
        2.  从文件列表中**随机不重复**地抽取 **16 张** 图片。
        3.  将文件名映射为 Web 可访问的静态资源路径（例如 `/static/cards/photo-xxx.jpg`）。
        4.  将这 16 张图填入矩阵。

### 2.2 工具池 (Tool Pool)
游戏包含 **5 种** 固定的数字工具。无论有多少玩家，这 5 种工具始终存在于系统中，并在玩家之间（或闲置区）轮转。

---

## 3. 数字工具组详细规格 (Digital Toolsets Specs)
*这是开发时的核心交互模块，每种工具对应不同的前端组件逻辑。*

### 🛠️ 工具 A：路径绘图器 (The Shoelaces)
* **组件类型**：`CanvasPath`
* **交互逻辑**：
    * **画布**：空白背景。
    * **输入**：鼠标点击或拖拽绘制线条。
    * **限制**：
        * 最多允许绘制 **2 条** 独立的路径（可以是直线或贝塞尔曲线）。
        * 线条必须是单色的（通常为黑色或白色）。
        * **不支持填充**，仅限线条勾勒轮廓。

### 🛠️ 工具 B：像素网格 (The Pixel Grid)
* **组件类型**：`GridSelector`
* **交互逻辑**：
    * **画布**：**3x3** 的固定网格。
    * **调色板**：9 种固定颜色（红、橙、黄、绿、蓝、紫、黑、白、褐）。
    * **输入**：点击网格中的格子，循环切换颜色或选中颜色后填充。
    * **限制**：
        * 必须填满所有 9 个格子，不能留空。
        * 极其低像素化的表达方式。

### 🛠️ 工具 C：图标组合 (The Icon Set)
* **组件类型**：`EmojiPicker`
* **交互逻辑**：
    * **资源库**：系统预设一组通用 Emoji 库（约 50-60 个基础图标，涵盖自然、物品、符号等）。
    * **输入**：拖拽图标到画布上，支持简单的位置摆放。
    * **限制**：
        * 画布上最少 **2 个**，最多 **5 个** 图标。
        * **支持 90 度旋转**，不支持缩放。
        * 侧重于通过“概念组合”来暗示图像内容。

### 🛠️ 工具 D：字母拼贴 (The AEIOU Collage)
* **组件类型**：`TextRotator`
* **交互逻辑**：
    * **资源库**：无限供应的 **A, E, I, O, U** 五个大写字母。
    * **输入**：
        * **拖拽**：将字母拖入画布。
        * **旋转**：支持任意角度旋转；点击字母可快速 **90度** 旋转（改变字母的几何语义，如 `A` -> `>`）。
        * **堆叠**：支持层级遮挡 (Z-index)。
    * **限制**：
        * 画布上最多存在 **10 个** 字母图元。
        * 利用字母的几何形状而非语言含义作画。

### 🛠️ 工具 E：几何堆叠 (The Shape Stacker)
* **组件类型**：`ShapeBuilder`
* **交互逻辑**：
    * **资源库**：7 种空心二维几何图形（正方形、长方形、三角形、圆形、拱形、椭圆、正六边形）。
    * **输入**：
        * 拖拽形状到画布。
        * 支持 **360度** 自由旋转。
        * 支持位移和堆叠。
    * **限制**：
        * 只能使用这 7 种形状进行拼凑。
        * 强调二维图形的组合表达。

---

## 4. 游戏流程逻辑 (Game Loop Logic)

### 阶段 0：初始化 (Setup)
1.  Server 读取本地 `.cyber_pictures` 目录，洗牌并选取 16 个文件。
2.  建立玩家列表 `Players`。
3.  初始化工具分配状态 `Tool_Assignment = [0, 1, 2, 3, 4]`。

### 阶段 1：发牌 (Deal)
* **系统行为**：为每一位**活跃玩家**随机分配一个秘密坐标 `(Row, Col)`。
* **数据可见性**：
    * **Server**：记录所有人的目标 `Target_Map = { p1: "A1", p2: "C3", ... }`。
    * **Player Client**：只能看到自己的目标（例如 "你的目标是 B-3"）。
* **闲置处理**：如果玩家人数 < 5，未被玩家持有的工具**不分配**目标坐标。

### 阶段 2：创作 (Crafting Phase)
* **状态**：所有玩家同时进行。
* **玩家行为**：在 UI 上使用当前分配到的工具，针对目标图片进行创作。
* **数据提交**：玩家点击“完成”后，客户端将画布状态序列化为 JSON 发送给服务器。

### 阶段 3：竞猜 (Guessing Phase)
* **展示**：屏幕显示所有已提交的作品（隐藏作者名，仅标记为作品 #1, #2...）。
* **输入**：
    * 每位玩家必须为**除自己以外**的所有作品猜测坐标。
    * UI 提供下拉选择框或矩阵点击：范围 [A1] - [D4]。
* **同步**：等待所有玩家提交猜测后，自动进入下一阶段。

### 阶段 4：结算 (Scoring Phase)
* **计分算法**：
    1.  **猜测分 (Guess Points)**：玩家每猜对一副别人的图 -> **+1 分**。
    2.  **艺术家分 (Artist Points)**：玩家的图被别人猜对 -> **+1 分**（每有一个人猜对就加一分）。
* **展示**：公布本轮答案（Who drew What），展示本轮得分及总分榜。

### 阶段 5：轮换 (Rotation Phase)
* **核心逻辑**：
    * 工具池相对于玩家进行顺时针移动。
    * `Next_Tool_Index = (Current_Tool_Index + 1) % 5`
* **视觉效果**：前端显示工具图标发生移动，新工具入场。
* **循环检查**：
    * `Current_Round += 1`
    * 如果 `Current_Round <= 5`，回到 **阶段 1**。
    * 否则进入 **游戏结束**，展示最终胜者。

---

## 5. 数据结构参考 (Data Structures for Implementation)

```json
// 游戏状态对象 (GameState Example)
{
  "round": 1, // 当前轮数 (1-5)
  "phase": "guessing", // setup, crafting, guessing, scoring, ended
  
  // 图片矩阵数据 (从本地加载)
  "matrix": [
    { 
      "id": "A1", 
      "filename": "photo-1556910103.jpg", 
      "url": "/static/cards/photo-1556910103.jpg" // 映射后的静态路径
    },
    { 
      "id": "A2", 
      "filename": "photo-1484101403.jpg",
      "url": "/static/cards/photo-1484101403.jpg" 
    }
    // ... 共16个
  ],

  "players": [
    {
      "id": "p1",
      "name": "Alice",
      "score": 0,
      "currentToolIndex": 3, // 本轮使用工具索引 (对应 AEIOU)
      "targetCoordinates": "B2", // 本轮秘密目标
      "submission": {
         // 创作数据 (JSON)
         "type": "aeiou",
         "elements": [
            { "char": "A", "x": 10, "y": 20, "rotation": 90 },
            { "char": "O", "x": 50, "y": 50, "rotation": 0 }
         ]
      }
    }
    // ... 其他玩家
  ]
}
```

## 6. 特殊规则：人数不足 (Less than 5 Players)
* **场景**：例如 3 人局 (Player A, B, C)。
* **工具池**：依然维持 5 个工具 `[T0, T1, T2, T3, T4]`。
* **分配**：
    * Round 1: A->T0, B->T1, C->T2. (T3, T4 闲置)
    * Round 2: A->T4 (上轮闲置的), B->T0 (A传来的), C->T1 (B传来的).
* **处理**：闲置的工具在 UI 上不显示，也不参与创作和评分，仅在后台逻辑中参与轮换计算。

## 7. UI 优化与图片预览（2026-12-06）

- 保留 Matrix、Craft / Guess / Round Results、Players 的分区和移动端顺序。桌面并排展示 Matrix 与当前工作区，手机按原顺序上下排列，不额外嵌套外框。
- 将游戏名与 Help 放入共享 Game 标题栏，保留 Reconnect 同行，Explain 继续由 Room Control 管理。状态栏、区块标题、按钮和玩家列表紧凑排列，长姓名允许换行，不使用玩家编号代替姓名。
- Matrix 保留 4×4 网格及秘密目标高亮。每张照片使用原生按钮，手机轻点、桌面点击或键盘 Enter 均可打开完整图片预览；预览使用 `object-fit: contain`，不裁掉原图内容。
- 预览显示照片坐标、当前位置和 Previous / Next，可用左右方向键切换。Close、Escape、点击窗口外关闭，焦点回到原照片，不能提交猜测或改变创作。推进器在预览期间暂停，关闭后继续，不额外消耗尝试次数。
- 滚动 Matrix 不触发预览。相同矩阵的状态广播不重建照片节点，保留焦点；新轮次、更换矩阵、清理状态和切换游戏关闭旧预览。竞猜状态更新保留已选坐标及选择框节点。
- 画布与舞台保持正方形，像素网格保留空白棋盘格，七种工具均限制在容器内。字母、图标、几何图形统一使用 360×360 逻辑坐标，屏幕变化不改变提交作品的位置比例；拖动支持区域外松手及 `pointercancel`，取消不触发轻点旋转。
- 非操作性状态提供桌面悬停、手机点击的说明浮层，3 秒后自动消失；可操作照片、画布、按钮和选择框不弹此类提示。双语 Help 增补预览说明，Explain 点照片只解释，不打开预览；禁用提交按钮仍可解释。
- Players 可折叠，Works & guesses 可折叠并限高滚动；本人作品、得分和玩家行使用一致强调色。保留既有提交、竞猜、计分、轮换和 Download Memories 接口，本次不改后端游戏规则。

### 验收记录

- 修改文件：`static/games/cyber_pictures.html`、`static/games/cyber_pictures.css`、`static/games/cyber_pictures.js`、`static/game_assets.js`、`static/index.html`、`tests/cyber_pictures.browser.cjs`、本文件。共享清单与首页只修改本游戏资源、标题接入和缓存版本，保留其他并行改动与暂存状态。
- Chrome 桌面 / 触摸上下文检查 320、390、1024、1440px，人工复核布局、图片预览、Help、七种工具、竞猜和长姓名结算截图；无页面横向溢出，标题与 Help / Reconnect 保持同行。截图位于忽略目录 `tmp/cyber-pictures-ui-qa/`。
- 新增浏览器回归覆盖懒加载、16 张照片及目标框、完整图片与前后导航、键盘与触摸、Close / Escape / 遮罩及焦点恢复、预览与广播后的创作和猜测保留、换轮 / 清理 / 切游戏关闭、手机滚动不误触、说明浮层自动消失、Help / Explain、禁用按钮解释、七种工具、拖动越界结束 / 取消、尺寸变化保持作品、推进器预览暂停、竞猜与 Next Round 动作载荷。四档宽度均通过。
- 前端样式合约与限定 Cyber Pictures 的 Help 合约共 13 项、修改 JS / 测试脚本语法、Cyber Pictures stub smoke、`git diff --check` 通过。整组前端合约早期运行通过，最后重跑时其他并行开发的 `cv_life` 在 `test_explain_keys_covered_in_markup` 中缺少 `discount` 的可解析解释而失败，未修改其代码或断言。UI-only 未运行游戏逻辑或全量 Python 测试。
- 既有 `tests/game_assets.browser.cjs:50` 因首页脚本白名单漏掉已存在的 `shared_help.js`、`shared_effects.js` 失败，未修改该无关断言；本游戏浏览器回归已验证本游戏的真实按需加载和样式安装。
- 未检查 / 保留例外：实体 iOS / Android / Windows 未实测，本地 `.cyber_pictures/` 为空，使用测试脚本内生成的横向图片验收，未写入图库或下载资源。原后端允许任意玩家点击 Next Round 推进，且终局没有全员确认后 Play Again 的流程，本次仅保留轮末展示与手动推进，不扩大到规则改造。因此本次相关布局与新增交互验收通过，不宣称 DEV_GUIDE 全部验收通过。

## 8. 下一轮全员确认（2026-12-20）

取代 §7 验收记录里「任意玩家点击 Next Round 即可推进」的说明。

### 规则

- Scoring 阶段改为**全员确认**：每位玩家都要按下一次 `Next Round`，全部确认后才进入下一轮并重新发牌（§4 阶段 5）。
- 已确认的玩家记在状态 `next_round_ready`（按确认先后）。同一轮内重复确认返回 `already ready`，不能撤销。
- **Bot 默认立即确认**：`bot_move` 在 Scoring 阶段返回 `{"type": "next_round", "delay_ms": 0}`，不加思考延迟；已确认的 bot 之后 `bot_move` 与 `get_legal_actions` 都返回空。bot 不会卡住真人，真人也不需要等 bot。
- 第五轮结算后直接进入 `ended`，没有 `Next Round`，本次不改终局重开。
- `next_round_ready` 随状态存档。旧存档没有这个字段时按空列表处理，第一位确认的玩家会补上字段。

### 视图

`get_public_view` 在 Scoring / Ended 阶段新增：

| 字段 | 含义 |
| --- | --- |
| `next_round_ready` | 已确认的玩家 id 列表 |
| `next_round_total` | 本局玩家总数 |
| `you_ready` | 查看者是否已确认 |
| `players[].ready` | 每位玩家是否已确认 |
| `allow_next_round` | 处于 Scoring、非末轮、查看者是玩家且尚未确认时才为 true，旁观者与已确认者为 false |

### 前端

- `Next Round` 旁新增状态行：未确认时显示 `x / y ready`，已确认后按钮变为禁用的 `Ready ✓`，状态行显示 `Waiting for others · x / y ready`。
- Players 列表在 Scoring 阶段给每位玩家标出 `Ready ✓` 或 `Waiting…`。
- 确认请求加本地防连点锁：点击后按钮立即禁用，收到新状态或 3 秒后解锁，避免重复发送。
- Help「回合流程」章节和 Explain 的 `next_round`、`next_round_status`、`players` 文案同步说明全员确认与 bot 自动确认。

### 文件与验收

- 修改：`game/cyber_pictures.py`、`static/games/cyber_pictures.{html,js,css}`、`static/game_assets.js`（本游戏脚本 / 模板 / 样式版本）、`static/index.html`（清单版本 v637 → v638）、`tests/cyber_pictures.browser.cjs`、本文件。新增 `tests/test_cyber_pictures.py`。
- 逻辑：`python3 -m unittest tests.test_cyber_pictures` 10 项通过，覆盖单人确认不推进、重复确认被拒、全员确认才推进、视图按查看者区分、bot 立即确认（`delay_ms: 0`）、bot 不卡真人、存档往返、旧存档无 `next_round_ready`、非 Scoring 阶段拒绝、末轮直接结束、bot 打完五轮，以及真实房间（DummySio）里经 app 的 bot 调度器确认后仍等真人点。
- 前端：`node --check static/games/cyber_pictures.js`、`node scripts/smoke_load.cjs cyber_pictures` 通过；`tests/cyber_pictures.browser.cjs` 在 320 / 390 / 1024 / 1440px 通过，新增断言覆盖确认进度、玩家标记、确认后禁用与防连点；目视复核 320px 与 1440px 结算截图，按钮与状态行、玩家标记无重叠或溢出。
- 合约：`python3 -m unittest tests.test_help_contract tests.test_frontend_style_assets` 通过（16 项，8 项跳过）；`python3 -m unittest tests.test_server_hooks` 28 项通过；`git diff --check` 通过。
- 未检查 / 保留例外：没有跑真实双浏览器 Socket.IO 整局，只验证到 app 层 DummySio 集成。`tests.test_game_tags` 报 `azul_sintra`、`marrakech` 缺标签，与本次改动无关，未修。`tests/game_assets.browser.cjs` 的既有脚本白名单问题未重跑。实体手机 / Safari / Windows 未实测。`game/updated_at.json` 未重新生成，本次只改规则，不涉及注册。

## 9. Download Memories 导出缩略图（2026-12-20）

- 现象：线上点击 📜 报 `Download timed out. Please try again.`。导出把每局 16 张目标照片的原图以 base64 内嵌，5 局共 80 张约 11.6 MB（gzip 8.7 MB），而前端给整个下载只有 15 秒预算。
- `game/cyber_pictures.py`：回忆导出改为内嵌缩略图（最长边 360 px、JPEG 质量 72，按 EXIF 方向摆正，透明图铺白底）；缩略图不比原图小时保留原图；同一次导出内相同文件只编码一次，并保留 256 项进程内缓存（路径 + mtime + 大小作为键）；无 Pillow 时回退原图，文件名非法或缺失时显示 `No image` 占位。
- `app.py`：`/api/room/memories` 先做状态快照，再在 `run_in_threadpool` 中构建，不阻塞事件循环，也不会读到进行中对局正在修改的状态。
- `static/room.js`：响应头仍用 15 秒，正文改用 180 秒空闲预算并按数据块续期，同时流式显示已下载体积。
- 实测（线上 106 张素材、5 局 80 张）：11.63 MB → 1.56 MB，gzip 8.74 MB → 1.15 MB；首次构建 1.8 秒，缓存后 0.01 秒。
- 房间级通用说明见 [25.1.md](25.1.md) 的 “Export size and download timeout”。
- 测试：`python3 -m unittest tests.test_cyber_pictures_memories`（9 项）、`node tests/room_download.node.cjs`（3 项）。

## 10. 鞋带线长度限制（2026-12-20）

### 规则

- 鞋带线(Shoelaces)的两条路径**共用一段固定长度**，总长上限 `720` 画布单位，也就是 360 px 画布边长的 2 倍；原来「最多 2 条路径」的规则不变。
- 长度按折线累加，即相邻采样点之间的欧氏距离之和。绘制时如果下一段会超出剩余长度，就把这一段按比例截断到恰好用完，然后本次笔画结束，长度条显示 `No shoelace left`。
- 剩余长度为 0 时不能再起笔。Undo Path 撤销最后一条并归还它用掉的长度，Clear 清空并归还全部长度。
- 长度按画布尺寸归一化到 360 单位，放大画布坐标不会换来更长的线。

### 服务端

- `game/cyber_pictures.py` 新增 `SHOELACE_MAX_LENGTH = 720`（与前端 `CYBER_SHOELACE_MAX_LENGTH` 一致，有测试锁定）、`SHOELACE_REFERENCE_SIZE = 360`、`SHOELACE_LENGTH_EPSILON = 0.5`。
- `apply_action` 在 `submit_crafting` 且工具是 `shoelaces` 时调用 `_validate_shoelace_submission`：结构非法返回 `invalid shoelace paths`，总长超限返回 `shoelace too long`，该作品不会入库。
- `_bot_submission("shoelaces")` 用 `_trim_shoelace_paths` 把随机生成的路径裁到预算内，避免 bot 被拒后卡住整轮。
- 只校验新提交，旧存档里已有的作品不受影响。

### 前端

- 画布下方新增剩余长度条 `#cyberShoelaceMeter`，实时显示 `Shoelace left: N%`，用完时变红并显示 `No shoelace left`。
- Explain 新增 `shoelace_meter`，更新 `shoelace_canvas`、`shoelace_undo`、`shoelace_hint`；Help「线条类工具」同步说明长度上限和撤销归还长度。

### 文件与验收

- 修改：`game/cyber_pictures.py`、`static/games/cyber_pictures.{js,html,css}`、`static/game_assets.js`（脚本 / 模板 / 样式版本）、`static/index.html`（清单版本）、`tests/test_cyber_pictures.py`、`tests/cyber_pictures.browser.cjs`、本文件。
- 逻辑：`python3 -m unittest tests.test_cyber_pictures` 18 项通过，新增 8 项覆盖预算内通过、超预算拒绝、两条路径共用预算、按画布归一化、结构非法拒绝、裁剪函数、bot 作品不超预算、前后端常量一致。
- 前端：`node --check`、`node scripts/smoke_load.cjs cyber_pictures`、`tests/cyber_pictures.browser.cjs`（320 / 390 / 1024 / 1440px）通过，新增断言覆盖画满即停、用完后不能起笔、Undo 归还长度、长度条文字不溢出、长度条 Explain；目视复核四档宽度的长度条满 / 空截图，位置在 `tmp/cyber-pictures-ui-qa/shoelace-*.png`。
- 合约：`python3 -m unittest tests.test_help_contract tests.test_frontend_style_assets`（16 项，8 项跳过）、`tests.test_cyber_pictures_memories`（9 项）、`tests.test_server_hooks`（28 项）通过，`git diff --check` 通过。
- 未检查 / 保留例外：实体手机和 Safari 未实测；预算按画布边长 2 倍设定，需要更紧或更松时只改前后端同名常量即可。

## 11. 提交后锁定创作区（2026-12-20）

### 问题

- 提交作品后前端只禁用了 Submit Creation 按钮，各工具的绘制和编辑处理函数没有拦截，玩家仍能继续修改自己的作品。

### 规则

- 按下 Submit Creation 后创作区立即锁定，不等服务端广播：所有会改动作品的入口（画布绘制、拖动、旋转、撤销、清空、调色板、滑块、推进器发射与撤销）一律拦截。
- 锁定期间创作区内所有按钮和输入控件置灰，画布和舞台显示禁用光标，并出现提示条 `Submitting… Editing is locked.`，服务端确认后变成 `Submitted. Editing is locked.`。
- 锁定不影响照片放大预览，也不影响 Explain：锁定的画布和禁用的按钮仍然可以点出解释。
- 新一轮开始后自动解锁。提交请求 5 秒内没有等到服务端确认时也会自动解锁，避免玩家被卡住。
- 服务端规则不变：同一玩家第二次 `submit_crafting` 仍返回 `already submitted`，已存作品不会被覆盖。

### 实现

- `static/games/cyber_pictures.js` 新增 `isCyberCraftingLocked()`、`applyCyberCraftingLock()`、`beginCyberSubmitPending()`、`resetCyberSubmitPending()`，在 24 个会改动作品的函数和事件处理开头加锁，并在每次渲染后重新计算锁定状态。
- `static/games/cyber_pictures.html`、`static/games/cyber_pictures.css` 新增提示条 `#cyberCraftLocked` 和锁定样式。Explain 新增 `craft_locked`，更新 `submit_craft`，Help「回合流程」补充锁定说明。
- `static/game_assets.js`、`static/index.html` 升版本：脚本 `app_v9`、模板 `v5`、样式 `v6`、清单加载器 `v643`。

### 文件与验收

- `tests/test_cyber_pictures.py` 新增 `test_second_submission_cannot_replace_the_first`（该模块共 19 项）。
- `tests/cyber_pictures.browser.cjs` 新增断言：提交后所有创作控件禁用、七种工具的状态在直接调用修改函数后不变、真实拖动不再产生路径、锁定的画布仍可 Explain、新一轮解锁、提交请求发出后立即锁定且只发一次 `submit_crafting`。
- 结果：`python3 -m unittest tests.test_cyber_pictures tests.test_cyber_pictures_memories` 28 项通过，`tests.test_help_contract` + `tests.test_frontend_style_assets` 16 项通过（8 项跳过），浏览器回归在 320 / 390 / 1024 / 1440px 通过且页内无报错，`git diff --check` 通过。锁定状态截图在 `tmp/cyber-pictures-ui-qa/locked-*.png`。
- 未检查 / 保留例外：实体手机和 Safari 未实测。提交后刷新或重连时，创作区不会用 `your_submission` 还原已提交的画面，只会显示空白的锁定工具，这是已有行为，本次没有改。
