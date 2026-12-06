现在我希望引入第三个游戏，也就是你画我猜。

这个游戏的版本很多，我希望你能做到《传情画意》这个桌游一样，它的重点是
- 第一轮：每个玩家都可以抽到一个初始题目，每个人画完之后，把画交给自己的下一位玩家
- 第二轮：每个玩家都猜测自己面前的画是什么，并把词交给自己的下一位玩家
- 第三轮：根据新的词作画，重复如同第一轮的步骤

注意，玩家数量和奇偶性，会导致轮数有区别，但最后一轮，一定偶数轮。最后一轮猜到的词，需要跟初始词进行比较。

你需要引入一个复盘的环节，方便每个人看每个题目是如何画出来的。

你需要把你的设计保存到 designs/3.1.md，先征求我的意见，再写代码。

## 2026-12-06 字数提示、Clear 与界面规范修复

### 原因与处理

- 已复现：第一局开启 Answer Length 后，同局第二、四轮均有正确字数，但由另一位玩家点 Play Again 时，其未同步的 checkbox 默认值会把设置覆盖为 false。现在公共视图只返回 language、guess_method、show_answer_length，所有客户端同步已开局配置，再开局从权威配置取值，房间也保存这三项。猜词始终按当前画作真正对应的词计算非空白字符数，不公开原词或整份题库。
- 原 Clear 调用中文原生 confirm，在不支持或抑制该对话框的嵌入式浏览器中表现为无操作。改为画布内的英文确认，Clear Drawing 执行清空，Cancel、遮罩空白、Esc 取消，键盘焦点在确认按钮间循环，取消后返回 Clear。
- 画布使用 Pointer Events 与 pointer capture，鼠标／触摸移出画布后抬起、touchcancel 和失焦都结束绘图。单击也留下圆点，橡皮画回不透明白色。提交后锁定编辑，重连恢复本人已提交的图或词，不向其他玩家返回私有作品。
- 每轮全员提交后暂停，保留本人作品，所有人点 Next Round 才传递画册。最终复盘所有人点 Finish Review 后才能 Play Again 或 Reopen。Bot 自动确认，最后一位为 Bot 时同步房间结束状态。既有 game_over=true 的复盘存档继续兼容。

### DEV_GUIDE 布局与交互

- 主体直接放在 Game 中，标题替换为 Draw & Guess，不再重复一行内嵌标题。Help 与 Reconnect 同行，Explain 复用 RC 唯一入口，长规则只放中英文 Help；Explain 包括禁用按钮并阻止真实绘图或提交，Esc 退出。
- 画布和待猜图片按可用宽度铺开，桌面根据屏高限制画布尺寸，让工具与提交尽量同屏。九色与四档笔刷紧凑排列；玩家状态移到侧边，手机默认折叠，复盘时默认折叠。画册使用可展开时间线，保留全名、颜色及形状标记，不用 P1/P2。
- 非交互提示支持桌面悬停、触摸轻点与三秒消失，触摸滚动不会误开提示。画布内部接管绘图手势，外部保留页面滚动。清空是修改真实画作，不是被禁止的 Clear Selection。
- Room 配置与全部游戏标记留在 draw_guess.html 懒加载片段，首页仅保留挂载点；开局隐藏配置，切房隐藏并支持复用。保留 CSS 两个既有 media 分组，更新资源版本及首页清单／公共脚本版本，未修改公共 CSS。
- 复盘提供 Download Memories，复用 HTML 导出，包含玩家、配置、原始题目、原始图像、猜词及最终对照。无计分机制，因此用 Match／Changed 与完整链路代替虚构分数。

### 验收记录

- 本次修改文件：`app.py`、`game/draw_guess.py`、`game/definitions.py`；`static/games/draw_guess.js`、`static/games/draw_guess.html`、`static/games/draw_guess.css`；`static/games/shared.js`、`static/game_assets.js`、`static/index.html`；`tests/test_draw_guess.py`、`tests/draw_guess.browser.cjs`；`designs/3.1.md`、本文件。保留其他本地改动，未提交、部署或修改根 README。
- Chrome 桌面／触摸上下文检查 320、390、1024、1440px：绘图、猜词、轮末暂停、最终复盘、长姓名、Help 和 Explain，无整页横向滚动或内容溢出，Help／Reconnect 同行。截图人工检查，输出在忽略目录 tmp/draw-guess-qa/browser/。
- tests/draw_guess.browser.cjs 覆盖真实四人四轮、另一玩家再开局、第二／四轮字数、重连恢复图与词、提交锁定、Clear 确认与取消、焦点循环、橡皮、画布外抬起、触摸绘图与取消、外部滚动、提示轻点与滑动区分、中英 Help、禁用按钮 Explain、Esc、Download Memories 文件名与内容、切换游戏和懒加载不重复。
- tests/test_draw_guess.py 覆盖 3–8 人轮数、每次猜词字数及存档恢复、关闭提示、旁观者与其他玩家隐私、旧绘图缺失 hint 的回退、全员确认与重复动作拒绝、旧终局存档、Bot 确认、动作 schema，以及实际房间开局／再开局／禁止提前重开。
- `python3 -m unittest tests.test_draw_guess tests.test_room_session tests.test_bot_threading tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names tests.test_ai_metadata tests.test_game_dev_order`：93 项，90 通过、3 项既有 Help 迁移检查按测试设计跳过。新增 Draw & Guess 测试全部通过，包括最后一位 Bot 确认的房间广播。
- Draw & Guess 浏览器回归、`node --check`（游戏脚本、shared.js、game_assets.js、浏览器回归）、`node scripts/smoke_load.cjs draw_guess`、Python 编译检查及 staged／unstaged `git diff --check` 通过。
- 既有 `tests/game_assets.browser.cjs` 在首页资源断言即失败：期望仅加载 shared.js，但基线首页还加载 shared_help.js、shared_effects.js，未进入后续测试。本次不修改这项无关基线断言，游戏自身的懒加载、Room 模板挂载及切房复用通过专项浏览器验证。
- 全量 `OPENBOARDGAME_QUICKDRAW_OFFLINE=1 QUICKDRAW_OFFLINE=1 python3 -m unittest`：5,892 项，15 项失败、3 项跳过。失败分布为 Ark Nova 集成静态契约 5 项与 map5a 生成物 1 项、Bomb Busters 第 45 关选项及组合计数 4 项、Marrakech 缺失标签 1 项、Halli Galli 翻牌／拍铃 4 项；这些失败不在本次 Draw & Guess 修改逻辑中，未顺带修复。完整日志在忽略目录 `tmp/draw-guess-qa/unittest-full.log`。
- 本次相关 DEV_GUIDE 布局、Help／Explain、轮末暂停及绘图交互已通过专项验收；由于上述全量与旧资源浏览器检查未通过，不宣称全项目检查通过。
- 未实测实体 iOS、Android、Windows 或原生浏览器对话框受限的具体客户端；Clear 已不依赖原生对话框。未修改 Bot 识图、QuickDraw 资源或翻译模型，本次无需新增模型／依赖。
