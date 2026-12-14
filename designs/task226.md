# Task 226: 共享 Hint 对话框（中英双语）

## 目标

- 所有带 Hint 的游戏共用一个 Hint 对话框：中英切换、标题栏、Close、Esc、点击遮罩关闭、焦点归还、滚动位置保持都由共享组件负责。
- Hint 的内容必须同时有中文和英文，语言与 Help / Explain 共用同一个开关（`obgHelpLang`，持久化在 `localStorage`）。
- Hint 文案要短、要讲人话：一眼能看懂现在该做什么、为什么。

迁移前 24 个游戏各自实现 Hint：13 个已有中英切换，4 个内容双语但没有切换按钮，7 个只有单语或根本没有对话框。

## 组件

`static/games/shared_help.js` 新增 `window.obgCreateHint(config)`，返回 `{ open, close, isOpen, refresh, element, lang }`。

| 字段 | 作用 |
| --- | --- |
| `gameId` | 必填，写入 `data-obg-hint-game` |
| `render(lang)` | 必填，返回 Hint 正文 HTML；`lang` 为 `"zh"` 或 `"en"` |
| `button` / `buttons` | Hint 按钮元素，组件负责同步 `aria-expanded` |
| `title` | 可选，字符串或 `{ zh, en }`，默认 `Hint` |
| `onOpen` | 打开前调用，用于退出 Explain、关闭 Help、隐藏 tooltip、请求服务端 Hint |
| `onClick(event, dialog)` | 对话框内点击时调用，用于条目跳转或选择 |
| `onClose` | 关闭后调用 |
| `className` | 追加到对话框上的游戏专属类名 |

行为：

- 对话框结构与 Help 一致：`.obg-help-dialog.obg-help-compact.obg-hint-dialog`，标题栏是标题、中 / 英切换、Close，正文在 `.obg-help-body`。
- 中 / 英按钮调用 `setLang`，通过 `obg:help-lang` 事件让本对话框、Help、Explain 以及其他已打开的组件一起重绘。
- `refresh()` 在对话框打开时原地重绘，保留滚动位置与已展开的 `<details>`。
- Esc 由共享的 `keydown` 捕获处理（与 Help 相同），关闭后焦点回到打开前的元素。
- 游戏面板被隐藏（切游戏 / 换房）时自动关闭，避免残留的 Hint 盖在别的游戏上。
- 标题与 Close 属于非游戏 UI，按 DEV_GUIDE 保持英文。

样式：`static/style.css` 增加 `.obg-hint-dialog` 正文默认值，全部包在 `:where()` 里（特异度为元素级），游戏自己的 Hint 样式永远优先。

## 文案要求

- 一条建议 = 一句话说清现在做什么 + 至多一句为什么。
- 不写长从句、不堆数字、不用「优先级 1」「估值 0.45」「启发式」这类内部说法，不复述规则。
- 用口语化的词；需要游戏术语时用游戏界面自己的词。
- 局势摘要最多三行，只留会影响决定的事实。
- 中英文都要读起来自然，不是逐字翻译。
- 只改措辞，不改建议逻辑、顺序、显示的数据和 HTML / CSS 结构。

## 游戏侧约定

- 游戏脚本只负责 `render(lang)` 的内容与交互，不再自己创建 `<dialog>`、切换语言或处理 Esc。
- 状态变化时调用 `refresh()`；离开游戏或状态失效时调用 `close()`。
- Hint 正文里的游戏专属类名保持不变，样式留在各游戏的 CSS 中；只删除已经失效的对话框外壳样式。
- 原先点击 Hint 按钮时做的清理（退出 Explain、关闭 Help、隐藏 tooltip）放进 `onOpen`。
- Explain 的 bypass 选择器里，对话框改用 `.obg-hint-dialog`；Hint 按钮本身也要放进 bypass，否则 Explain 模式下点不到。

## 接线

- `shared_help.js` 已在 `static/index.html` 全局加载，所有游戏直接可用，不需要写进 `GAME_ASSETS`。
- 改动游戏脚本 / 模板 / 样式后，按仓库规则升级 `static/game_assets.js` 中该游戏的 `?v=`，并升级 `static/index.html` 的加载器版本。
- acquire、castle_combo、pandemic、entropy_cats、dead_mans_draw 的 Hint 文案在服务端（`game/*.py`），改完要重启服务器才生效。

## 验收

`tmp/hint_check.cjs`（临时脚本，不进补丁）用无头 Chrome 走真实开局，对每个游戏在 320 / 390 / 1024 / 1440 四个宽度检查：

- 页面无横向滚动；Hint 按钮可见且点击后打开共享对话框；
- 标题、Close、中 / 英按钮齐全，按钮 `aria-expanded` 同步；
- 中文内容非空，切到英文后内容变化且 `lang` 正确，切回中文能还原；
- 对话框在视口内，标题栏控件不重叠不溢出，正文内容不溢出对话框；
- Esc 关闭并复位 `aria-expanded`；页面无报错。

结果：24 个游戏全部 46/46 通过。`gaia_project` 开局会自动弹出选种族面板盖住 Hint 按钮，脚本改用直接点击。

其他检查：`python3 -m unittest tests.test_hint_contract tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names` 通过；
`tests.test_acquire_ai tests.test_castle_combo tests.test_pandemic tests.test_entropy_cats tests.test_dead_mans_draw` 256 项通过；`git diff --check` 无问题。

`tests/test_hint_contract.py` 是新增的契约测试：带 Hint 按钮的游戏必须调用 `obgCreateHint`，模板里不得再有自带 Hint 对话框或语言按钮。

## 迁移清单

| 游戏 | 迁移前形态 | 备注 |
| --- | --- | --- |
| machi_koro | 模板 `<dialog>`，已双语 | 试点 |
| heat | 脚本创建 `<dialog>`，内容双语、无切换按钮 | 试点 |
| turn_the_tide、ace_of_spades | 脚本创建 `<dialog>`，自带中英按钮 | |
| castles_of_burgundy、skull_king、acquire、castle_combo、flower_fields、ticket_to_ride、gambler_gamble、gamblers_game、harmonies | 模板 `<dialog>`，自带中英按钮 | acquire 有两个入口按钮；castle_combo 的 Hint 来自服务端 |
| las_vegas | 与 Help 共用一个对话框，Hint 往标题栏注入语言按钮 | Help 保持原样 |
| cv_life | 脚本创建 `<dialog>`，内容双语、无切换按钮 | |
| pandemic | 模板 `<dialog>` 加提示条 dock，内容双语、无切换按钮 | 文案在 `game/pandemic.py`；Hint 按钮补进 Explain bypass |
| entropy_cats | 脚本创建 `<dialog>`，仅中文 | 补英文；`game/entropy_cats.py` 补英文卡名 |
| isle_of_cats | 浮层 div（不是 `<dialog>`），中文为主 | 补英文 |
| emerald_skulls | div 模态框，单语 | 补另一语言 |
| dead_mans_draw | 模板 `<dialog>`，单语 | 补另一语言 |
| cockroach_poker | 模板 `<dialog>`，仅英文 | 补中文 |
| scout | 没有对话框，按钮循环选中合法演出 | 改为列出合法演出，每条带「选择」 |
| guandan | 没有对话框，按钮自动选下一手 | 改为列出可出牌型（最多 12 个），每条带「选择」 |
| gaia_project | 自定义模态框 | 改为共享对话框 |

## 未确认项与例外

- 多数游戏的 Playwright 浏览器回归只更新了选择器，没有重跑（本机从仓库根目录解析不到 playwright；castle_combo、pandemic 由子代理用全局安装跑过）。
- acquire 的 `preview.error` 与 castle_combo 的 `bet.description` 只有英文，中文 Hint 里按原样显示。
- 部分游戏为了「一句为什么」删掉了推导过程和次要数字（例如 flower_fields 的算式、heat 的换挡费用明细、machi_koro 的卡牌效果文本）；决定相关的数字都保留。
- 工作期间另一个会话提交了 `91f0d350`，包含本次的中间状态，并删掉了 machi_koro 的一个 Help 章节；本次没有改动那个提交的内容。
- 未实测实体 iOS / Android 与 Windows 字体。
