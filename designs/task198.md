# Task 198: 糟了个糕！ That's Life! / Verflixxt!

## 范围与依据

- 游戏 ID：`thats_life`，2–6 人，经典守卫版。非羊了个羊、非蛋糕主题游戏。
- 身份、作者与 BGG 链接核对：https://zh.boardgamearena.com/gamepanel?game=thatslife
- 出版商英文规则：https://blog.amigo-spiele.de/content/ap/rule/02002-GB-AmigoRule.pdf ，采用其中 Pro Version 守卫规则。
- 标准路线参考：https://en.boardgamearena.com/doc/Gamehelpthatslife
- 不包含新版 Gift / Steal 行动板块，也不包含幸运板块仅影响塔中下一块的计分变体。Help 明确标注版本范围。

## 规则与状态

- 32 块道路板块：18 块负分（−1 至 −8，加 −1 至 −10）、8 块正分（+1 至 +8）、6 块幸运板块。
- 标准路线：−1 至 −8、六块幸运板块、+8 至 +1、−1 至 −10。可选将全部道路板块随机洗牌。
- 2–4 人各三枚棋子，5–6 人各两枚。八枚中立守卫初始保护六块幸运板块和 +7、+8。
- 第一座位先手，按座位轮流。每回合先掷一次骰，再移动自己一枚未完成的棋子，或与至少一枚玩家棋子同格的守卫。
- 数当前仍存在的道路板块，终点截断多余步数。离开的板块变空时必须取得该板块，非取得落点板块。起点与终点永不计分或收集。
- 任意棋子或守卫仍在原格上，都不能收集。守卫独处或完成后不能移动。全部棋子完成的玩家跳过后续回合。
- 所有玩家棋子完成即结算，守卫不必完成，路上未收集板块不计分。
- 每块幸运板块将一块负分变为等值正分，系统优先转换最负的板块。多余幸运为零分。最高分获胜，同分时幸运数量少者胜，仍同则共同获胜。
- 可选 1–3 局累计赛（数字版扩展）：每局结算暂停，全员 Next Round 才继续。累计得分相同时比较累计幸运数。下一局先手依座位轮换。最后一局停留最终结算，不自动重开。
- `roll` / `move` / `round_summary` / `game_over` 四阶段。服务器生成骰子并验证回合、棋子、守卫条件和动作字段。错误动作不修改状态。
- 保存完整路线、棋子、已收集板块、待选骰子、逐局分数和确认状态。公开视图不包含 seed、base_seed 或未来随机数。旁观者没有合法行动。

## AI

- 专用公开信息启发式，不读取随机种子。自动执行掷骰和局间确认。
- 评估离格即收集的真实分差，幸运转换考虑当前持有负分，并保留对未来负分的保护价值。
- 评估落点的正负收益、同格拥挤、提前完成的机会成本，以及移动守卫为自己或对手释放好板块的影响。
- 已加入战略 AI 元数据，选择器展示 🤖。不使用模型、商业 UI 素材或额外运行时依赖。

## UI 与 DEV_GUIDE 对照

- Track 与 Rounds 在 Room Control → Room 中配置，不放在游戏主板。配置卡仅对应大厅可见，开局、离房或切换游戏后隐藏。
- 主体直接位于 Game 中，不增加外层面板。桌面棋盘＋右侧玩家栏，手机为五至六列路线与双列玩家摘要。按阅读顺序编号及箭头指示移动，不需要地图平移或板块旋转。
- 同一玩家同格棋子按数量合并，避免多人起点或终点堆叠。棋子颜色配玩家名称、数量与文字提示。
- 掷骰后在来源棋子上选择，来源旁原地确认，落点高亮。空白与 Escape 取消，不设置独立 ACTION 区或 Clear Selection。
- 长历史默认折叠且内部滚动，全部收集板块在可滚动对话框中查看。所有对话框支持 Escape。
- 使用共用双语 Help / Explain，解释禁用控件且拦截真实动作。非交互图标桌面悬停、手机点击三秒提示，滑动不误选。
- 脚本、模板、CSS 按需加载。脚本初始化兼容 DOMContentLoaded 后执行，并同步现有房间和游戏状态。共享入口均以 typeof 守卫。
- Help / Reconnect 保持同行，RC 使用现有自动收起和 Explain 转移机制。非游戏 UI 为英文。

### 2026-11-23 开局配置移入 Room

- 将 Track / Rounds 从游戏欢迎区移到 Room Control → Room；沿用路线、局数和原有 `room:start` 载荷。配置卡仅对应大厅显示，开局、离房、切换游戏后隐藏。规则、AI、CSS 和局内交互未变。
- 本游戏修改：`static/games/thats_life.html`、`static/games/thats_life.js`、本文件；共同修改：`DEV_GUIDE.md`、`designs/room_control.md`、`static/index.html`、`static/game_assets.js`，新增 `tests/game_setup_location.browser.cjs`。
- Chrome 320 / 390 / 1024 / 1440px 检查并目视复核配置区，无内容或整页横向溢出。新增回归覆盖懒加载、Ready 保留、切房及返回、随机路线三局实际开局载荷、开局隐藏、刷新重连和离房隐藏，全部通过。
- `tests/thats_life.browser.cjs` 全部通过：四档大厅与局内布局、六人拥挤、来源原地确认、空白与 Escape 取消、真实移动、刷新、双语 Help、禁用 Explain、触摸提示与原生触摸滚动、轮末和终局。
- 前端样式与 Help 契约共 13 项、相关 JS `node --check`、`git diff --check` 通过。通用 stub smoke 失败于缺少 `window.obgCreateHelp`，对 HEAD 原版同样失败；真实浏览器按实际依赖加载后通过，未为此修改无关 harness。本次纯 UI 未跑游戏逻辑或全量套件。
- 已通过本次涉及的 DEV_GUIDE 布局与交互验收，无新增 UI 例外；因 stub 检查仍有上述既有限制，不能宣称所有检查完全通过。实体 iOS / Android 与 Windows 字体未实测，截图在忽略目录 `tmp/game-setup-location/`。

## 元数据

- BGG：https://boardgamegeek.com/boardgame/17240/thats-life
- 2026-11-21 实际调用 BGG dynamicinfo：averageweight = 1.3235，选择器为 1.32。
- 类型：毛线、赌狗。开发顺序、更新时间由 `scripts/gen_dev_order.py` 生成。

## 验收记录

- 初始实现的规则、房间、UI 记录分开列出。以下紧凑布局验收只覆盖本次前端修改，不替代全项目回归或跨平台实机测试。

### 2026-11-21 紧凑布局调整

- 针对空格高度、独立状态行和玩家摘要浪费空间的问题重新排版。桌面为 8／12 列路线，手机 320px 为 5 列、390px 为 6 列，保留完整位置编号。
- 合并回合、局数、骰子和 Roll 控件，取消重复的大骰子标题行与初始说明行。起终点改为紧凑条，只有真实行动出现后显示最后行动。
- 空格不再保留大块棋子空间。中立守卫和对方棋子使用无按钮外框的紧凑标记，可操作棋子仍保留至少 40×40px 目标。同色数量合并不变。
- 玩家摘要合并为可点击的紧凑两行卡片，点击整张卡查看全部收集板块，不再为每人单列 Tiles 按钮。单局不显示恒为零的累计得分，多局保留。
- 手机玩家摘要上移到路线前，与回合状态相邻。拥挤格自然增高，不裁剪棋子或叠放遮挡。
- 来源行的原地确认放在该完整路线行之后，避免插在单格后产生大段空白。切换宽度时重新计算确认位置，不触发游戏行动。
- 此次仅修改前端与对应验收文档／浏览器测试，不修改游戏规则、AI 或公共样式。

#### 修改文件

- `static/games/thats_life.css`：紧凑路线、状态、起终点和玩家摘要样式。
- `static/games/thats_life.html`：合并状态栏和简化重复标题。
- `static/games/thats_life.js`：紧凑棋子、整卡查看收集物、完整行后的确认及断点重排。
- `static/game_assets.js`：本游戏 JS／CSS／HTML 缓存版本升至 v2。保留其他游戏正在进行的资源版本更新。
- `static/index.html`：首页资源清单缓存版本同步递增；当前为 v303，未覆盖其他并行改动。
- `tests/thats_life.browser.cjs`：真实 Chrome 双客户端开局、操作、响应式和触摸回归。
- `designs/task198.md`：本次设计与验收记录。

#### 尺寸与交互验收

- 真实 Chrome、900px 高视口下，2 人初始 Game 内容高度为 320px 宽 610px、390px 宽 552px、1024px 宽 397px、1440px 宽 332px，四档完整初始局面均无需纵向滚动。
- 同样 390px 初始局面修改前为 1178px，修改后 552px，减少约 53%。1440px 初始局面由 660px 降至 332px，减少约 50%。这些数值仅指游戏内容，不包含 RC 和 Game 标题。
- 四档检查大厅、初始棋盘、六人长姓名、同格拥挤、来源确认、局间结算的边界及内容，无整页横向溢出、棋子覆盖或文字溢出。确认位于完整来源行后，无半行大块空洞。Help 与 Reconnect 同行，可操作棋子保持至少 40×40px。
- 验证真实掷骰、选棋、Move、空白取消、Escape、刷新重连、双语 Help 全章节、禁用 Roll 的 Explain、一问后退出、玩家收集物对话框、32 块收集物、最终结果。
- 验证非交互图标的触摸三秒提示、真实操作不弹提示、合成移动手势防误触，以及 Chrome DevTools 原生 touchStart / touchMove / touchEnd 页面滚动不误选。滚动区域外保留正常页面滚动。
- 四档初始截图及拥挤确认截图位于忽略目录 `tmp/thats-life/compact/`，已目视检查 320、390、1024、1440px 的初始截图，以及 320、390px 拥挤确认截图。

#### 检查与限制

- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：13 项通过。
- `PLAYWRIGHT_MODULE=<已安装路径> ROOM_TEST_URL=http://127.0.0.1:8783 node tests/thats_life.browser.cjs`：通过。
- `node --check static/games/thats_life.js`、`node --check tests/thats_life.browser.cjs`、`node --check static/game_assets.js`：通过。
- `git diff --check`：通过。本次纯 UI 不运行游戏逻辑或全项目测试，没有修改无关游戏或修复其失败项。
- 本次布局修改符合已验收的 DEV_GUIDE 门槛：主体直接展示、紧凑排版、无重叠溢出、就地操作、英文非游戏 UI、Help / Explain / Escape、滑动防误触、按需加载。游戏没有需要地图缩放、旋转或拖放的功能。
- 未在实体 iOS / Windows 上验证字体、Emoji 和输入。六人全部挤在同一棋格的极端状态允许自然增高并纵向滚动，以免缩小操作目标，不宣称任意局面都强制压进一屏。地图类要求不适用，不将此次视口验收描述为跨平台实机或全项目无例外通过。
