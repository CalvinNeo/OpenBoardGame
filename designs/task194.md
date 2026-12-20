# Task 194: 大家来找茬 (Spot the Difference)

game_id `find_diff` · 1–8 人 · `turn_mode="simultaneous"` · 独立进度计时赛

---

## 1. 玩法概述

这是一场**计时赛**，不是抢点游戏。

开局时服务端从素材池里**随机抽 5 张图**，并在每张图的 5 处差异里**随机抽 3 处**，
抽中的 3 处还必须**彼此离得足够开**，否则两处会被看成一处的（见 §3.7）。
组成这一局的题库。所有玩家跑的是**同一套题、同一个顺序**，但：

- 每个人有**自己的一份题板**，别人点中的地方不会从你这里消失；
- 每个人有**自己的一只表**，从开跑算起一直走到找完第 5 张图的最后一处，中途不暂停。

| 情况 | 结果 |
| --- | --- |
| 点中当前图上**你还没找到**的差异 | 该处在你的两边同时框出 |
| 找齐当前图的 3 处 | **自动**换到下一张，不用等任何人 |
| 点在不是差异的地方 | 锁住 **2 秒**不能继续点，这 2 秒照常计入你的用时 |
| 点在你已经找到的位置 | 什么都不发生，不计错 |

**不能跳过任何一张图。** 找不到就只能继续找，靠整局总时限（默认 10 分钟）收尾。

排名只看时间：先完赛的排在前面，用时越短越靠前；没跑完的人排在所有完赛者之后，
按已经找到的处数从多到少排。

一局在**所有人跑完**或**总时限到**时结束，画面停下来公布成绩和每张图的答案。
所有人点 **Continue** 才进入最终结算，结算后可以 **Play Again** 重新随机抽题。

## 2. 为什么是这个结构

### 2.1 为什么必须独立进度

"比较每个玩家完成的时间"要求每个玩家都有**自己的完成时刻**。
如果共用一块题板、谁先点中就归谁，那么慢的人永远拿不到差异，也就永远没有完成时刻，
时间根本无从比起。所以题板和标记必须按玩家分开。

### 2.2 为什么点错只锁时间、不扣分

既然唯一的指标是时间，再叠一套分数只会让排名规则变复杂。
2 秒锁定本身就是时间惩罚，而且它精确地打在"乱扫全图"这个坏策略上。

### 2.3 为什么不能跳过

允许跳过就要回答"跳过的罚时定多少"，那等于把一个纯眼力的比赛掺进一次性的讨价还价。
直接不允许跳过之后，规则只剩一条：**时间**。

### 2.4 不是策略型 AI 游戏

内置 bot 只是随机猎人，没有评估、没有规划，**不加入**
`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS`，Select Game 里不打 🤖。

## 3. 素材管线

### 3.1 产物

`.find_diff/`（已加入 `.gitignore`，与 `.cyber_pictures/`、`.aidixit/` 同惯例）：

```
.find_diff/
  manifest.json              # 32 关清单：底图名 + 每处差异的框、补丁名、像素位置与尺寸
  <scene>_a.jpg              # 干净底图 1600×1200
  <scene>_p0.png ... _p4.png # 每处差异一个无损补丁（从改过的图上裁下的矩形）
  work/                      # 中间产物：基准 PNG、视觉提议、抠图、预览图
```

**没有第二张完整图片。** 改过的画面由"底图 + 补丁"在**浏览器里**叠出来，
所以磁盘上不存在一张标着全部答案的图，答案被打散成 160 个小矩形，
不看 manifest 拼不回去。

生成与迁移命令：

```bash
python3 scripts/gen_find_diff.py base      # 32 张写实基准图
python3 scripts/gen_find_diff.py propose   # 视觉模型给出候选物件框
python3 scripts/gen_find_diff.py build     # 抠图 + 合成 + 补丁 + ground truth
python3 scripts/gen_find_diff.py patches   # 把已有的「底图+改图」迁移成「底图+补丁」
python3 scripts/gen_find_diff.py verify    # 用补丁重建改图后复核每一关
# 或 python3 scripts/gen_find_diff.py all
```

场景提示词在 `scripts/find_diff_scenes.py`（32 条）。

**每张图生成 5 处差异，比赛中只随机用其中 3 处。**

**仓库里没有图片**，新克隆的仓库必须先跑上面的命令；没有素材时 `init_game` 会直接抛出可读报错。

体积对比（32 关）：底图 + 改图 43.0 MB → 底图 + 补丁 **33 MB**。

### 3.2 关键设计：只用四种编辑

直接让图像模型"在原图上改 5 处"是**行不通**的——实测它会整图重绘
（全图平均像素差 15.5，19% 像素变化），差分出来是 1100+ 个连通域，
玩家会在画面各处看到"不一致"，ground truth 也无从谈起。

所以改成：**AI 只负责基准图，差异全部由脚本合成**，并且只用四种编辑：

| 操作 | 含义 | 为什么安全 |
| --- | --- | --- |
| `duplicate` | 把某个物件复制一份放到旁边空位 | 只需把抠图贴过去，不动原处 |
| `recolor` | 把某个物件整体换成另一种颜色 | 只在物件 alpha 内改 HSV |
| `flip` | 把某个物件水平镜像 | 背景不受影响 |
| `scale` | 把某个物件放大 1.24 倍 | 只向外扩张，不会露出空洞 |

这四种都**不需要背景修补（inpainting）**：改动的像素全部落在物件 alpha 蒙版内，
蒙版之外与原图**逐像素相同**。这正是 ground truth 能精确的原因。
代价是没有"删掉一个东西"这种差异类型——这是刻意的取舍。

### 3.3 蒙版怎么来

1. 视觉模型（`describe_images`）列出 12–14 个候选物件 + 粗略归一化框 + 类别建议。
2. 脚本按尺寸筛选（占画面 0.4%–8.5%），逐个裁剪 → `remove_image_background` 抠图。
3. **用视觉框把 alpha 裁回去**。抠图模型会把贴在一起的一堆东西当成"一个主体"
   （实测把篮子+台灯座、铜锅+木挂杆一起抠出来），裁回视觉框后邻居被切掉。
4. 校验后才采用：单一主连通域、蒙版不贴裁剪边（贴边就换更大的边距重试）、
   蒙版在其 bbox 内填充率 ≥ 0.34、腐蚀 5% 后不裂成两块。
5. 5 个物件必须互相不重叠、中心间距足够。间距要求**逐级放宽**
   （0.105 → 0.075 → 0.045 倍图宽），因为洞洞板工具墙、温室花架这类场景
   物件本来就挨得近，一刀切会整关失败。

### 3.4 校验与 ground truth

- ground truth 取**最终 alpha 落位后的 bbox**，归一化到 0–1，写进 manifest。
- 每个操作都会量一次可见性：改动像素数要在画面的 0.07%–5.5% 之间，
  蒙版内平均像素差 ≥ 20，否则整关判失败重来。
- `duplicate` 的落位要在原物件周围 8 个方向里挑背景最接近、边缘能量最低的位置。
- `recolor` 会记录已用过的色相，同一关内两个变色物件的色相差必须 > 0.12。
- `verify` 先用底图 + 全部补丁**重建**出改图再做差分。判据**不是**"可见连通域恰好 5 个"
  ——一处差异本身可能裂成多块（放大的长条物件中间断开就会），按连通域计数会误报。
  正确判据是两条：没有任何可见区域落在记录框之外（落在框内的像素占比低于 80% 即算越界），
  并且每个记录框都确实有明显变化。**当前 32 关全部通过。**

### 3.5 合成在浏览器里做

服务端下发的是**干净底图 + 本局要用的那几个补丁**，两张画框都加载同一张底图，
B 框再把补丁按像素位置 absolutely 定位叠上去。没有 canvas，没有服务端合成，
服务端**不依赖 Pillow，也不写任何文件**。

这个选择有两个前提，都是有意识接受的：

1. **答案位置会下发到客户端。** 补丁的 `at`/`size` 就是差异位置，玩家打开 devtools
   能直接看到。这是"随便玩玩"的定位下换来的简化：省掉了服务端合成、
   Pillow 运行时依赖、以及一套 `rounds/` 缓存目录。服务端仍然按同一批框校验每一次点击，
   所以手工构造的请求也拿不到分。
2. **补丁必须无损。** 补丁存 PNG。差异区域不会被第三次压缩，
   也就不会出现"哪块画质不一样"这种作弊线索。

补丁为什么能整块矩形贴：A 与改图在框外逐像素相同，所以矩形里除物件以外的部分
本来就是一样的，贴进来不引入任何额外内容。外扩 `PATCH_PAD = 3` px 是因为
ground truth 框来自 alpha 落位，抗锯齿边缘可能落在框外一两个像素。

叠放用百分比定位（`at / base_size`），所以无论画框被缩到多大，补丁都跟着底图一起缩放，
不会错位。UI 验收会直接断言每个补丁都加载成功、都落在画框内、且没有塌成零尺寸。

### 3.6 必须整张一起显示，否则等于报答案

底图约 450 KB，补丁平均 71 KB，**到达时间天然不一致**。如果边到边显示，
补丁会一个一个「冒」到已经可见的底图上——玩家不用找，盯着看哪里在变就行。
这是把合成放到浏览器之后最直接的一个坑。

所以换图时前端走 findDiffShowLevel()：

1. 立刻把两张画框的 src 摘掉、清空补丁层与标记层，题板进入 is-loading（visibility: hidden）；
2. 用 new Image() 把底图和本局全部补丁取回来，并 **await img.decode()**
   ——decode 解析的是「已解码、可立即绘制」，比 onload 更严格，能避免首帧闪一下；
3. 全部就绪后才一次性写入 src、构建补丁节点，再摘掉 is-loading。

期间 findDiffGuess() 直接 return，加载提示行显示 Loading the next picture...，
连点也不会误判坐标。token 递增保证旧的一次加载即使迟到也不会覆盖新的一关。

服务端另外下发 next_base_url：下一张的**干净底图**。底图不含任何答案，提前给不穿帮，
但能让浏览器在玩家还在做当前这张时就把大文件预热掉，显著缩短换图的黑屏时间。
最后一张没有这个字段。

这条有专门的回归测试：验收脚本起一个**冷缓存**上下文，把每个补丁响应延迟 600 ms、
底图延迟 250 ms，然后每 120 ms 采样一次题板状态，断言
**加载期间补丁数恒为 0、底图 src 恒为 null、画框 visibility 恒为 hidden**，
并且最终能收敛到「3 个补丁 + 底图就位」。

### 3.7 一局抽的 3 处必须彼此离得开

差异框是按物件位置算的，**相邻的两处会被看成一处的**。原来抽差异用的是
random.sample(range(5), 3)，完全不挑间距，实测 320 种组合里有 79 种（25%）
含一对相距不足 60 px 的差异；bike_shop 与 hardware 更各有一对间距为 0。
玩家反馈的「很多时候只有两个不一样的地方」就是这件事——不是少显示了，
是两处贴在了一起。

现在改用 _pick_spread_diffs()：枚举该图全部 want 元组合，取两两框间距都不小于
ROUND_MIN_GAP（画面宽度的 6.25%，1600 px 上是 100 px）的那些，再随机挑一个。
实测 32 张图在 120 px 阈值下都还能选出干净的三元组，所以逐级放宽的兜底
（1.0 / 0.6 / 0.3 / 0）实际上不会走到。加约束后 3000 对全部不低于 100 px，
而 200 次发牌仍产生了 190 种不同组合，变化性没有丢。

配置把 diffs 设成 5（用满全部差异）时不做筛选，那时候本来就没什么可挑的。

### 3.8 差异必须在**游玩尺寸**下仍然看得见

这一条是被玩家逼出来的，也是整套管线最后一个盲区。

生成时的可见性检查是在 **1600×1200 原生分辨率**上量的：蒙版内平均像素差 ≥ 20。
在这个尺度上一处 1.24 倍放大、或者一个近似对称物件的镜像，确实清清楚楚。
**但没有人用 1600 px 玩**——手机上画框只有 320 px 宽，缩放比 0.2。

按 320 px 参考宽度重新量全库 320 处差异，最弱的一批是：

    surf_shack        rolled straw mat    flip     平均差 12.4   变化像素 167
    dining_table      bottom-left knife   flip     平均差 17.4   变化像素 159
    cocktail_station  jigger              scale    平均差 19.1   变化像素 232
    watchmaker_bench  vise handle bar     scale    平均差 19.2   变化像素 226

**159 到 232 个变化像素，在 320 px 宽的画面上就是约 15×15 的一个小斑点。**
玩家扫图时不会把它当成一处差异——这正是「有的肯定没有 3 个不一样的」的真正来源，
而不是少显示了或者两处贴在了一起（那两条已经分别由 §3.7 和 §3.5 修掉）。
最弱的一批集中在 scale（14 处）和 flip（11 处）：放大只在物件外圈变一圈，
镜像一个近似对称的物体几乎什么都没变。

修法是给每个差异在 manifest 里存两个**在 320 px 参考渲染上量出来的数**：
ref_px（变化像素数）与 ref_mean（平均通道差），由 gen_find_diff 的度量阶段写入，
游戏模块不需要 Pillow 就能用。发牌时：

- ROUND_MIN_CHANGED_PX = 250、ROUND_MIN_MEAN_DIFF = 20.0，两项都过才算达标；
- _pick_spread_diffs 先在「间距达标 **且** 三处全部达标」的组合里随机；
- 抽不出就退到「间距达标里最强的那些」，再不行才退到「最不挤的那些」；
- _level_can_field_round 事先判断某张图能不能稳定凑出这样一组，**不能的图不进抽签池**
  （素材仍留在 manifest 里，只是不参与发牌）。

代价是 64 张图里有 8 张（beach、bike_shop、diving_gear、lab_bench、leather_workshop、
music_shop、puppet_backstage、vanity_table）凑不出全达标的三元组，因此不进池，
实际题库是 **56 关**。换来的是：6000 次发牌抽样中**不达标差异 0 个**，
最差强度 1.01；在 320 px 下合成 150 个回合，**没有任何一回合少于 3 个可见区域**。

旧 manifest 没有这两个字段时，_diff_strength 一律按达标处理，
这样升级过程中不会把整个题库清空。

## 4. 服务端状态与接口

状态是纯嵌套 `Dict`（仓库惯例，不用 dataclass）：

```python
{
  "game_id": "find_diff", "version": 2,
  "config": {"levels": 5, "diffs": 3, "total_seconds": 600},
  "turn_order": [...], "player_meta": {...},
  "level_pool": [id, ...],          # 素材池
  "levels": {id: {...}},            # id → 完整真值，只留服务端
  "run": [level_id, ...],           # 本局抽中的 5 张，顺序固定
  "plan": {level_id: [slot, ...]},  # 每张图抽中的 3 处差异下标
  "players": {
    pid: {
      "index": int,            # 当前进行到第几张（0 起）
      "found": [slot, ...],    # 当前图上已找到的差异
      "misses": int,
      "splits": [ms, ...],     # 每张图完成的时刻
      "finished_ms": int | None,
      "cooldown_until": int,
    }
  },
  "started_ms": int, "deadline_ms": int,
  "pending_timeout": {"at_ms": int} | None,
  "stage": "racing" | "results" | "game_over",
  "continue_ready": [...], "rematch_ready": [...],
  "ranking": [...], "game_over": bool, "winners": [...],
  "seq": int, "log": [...],
}
```

### 动作

| type | 字段 | 说明 |
| --- | --- | --- |
| `guess` | `level`（1 起）、`x`、`y`（0–1 归一化） | 点一下；`level` 与自己当前进度不符则判 stale |
| `continue` | — | 成绩页确认，进入最终结算 |
| `play_again` | — | 结算后重开，会重新随机抽题 |

命中判定用 bbox + `HIT_PADDING = 0.012` 的容差。

### 视图

`get_public_view` 的形状是 `{stage, config, levels_total, diffs_per_level,
started_ms, deadline_ms, server_now_ms, you, players, ...}`：

- `you`：**只有你自己**的题板、已找到的框、剩余数、用时、分段、冷却
- `you.level`：底图 URL、`base_size`、本局要叠的补丁列表（`slot` / `url` / `at` / `size`）、总数、next_base_url（下一张的干净底图，用于预热，见 §3.6）
- `players`：所有人的**进度数字**（第几张、当前图找到几处、是否完赛、完赛用时），
  不含补丁也不含框，所以别人的进度不会告诉你任何位置
- `ranking` / `review`：只在 `results` 与 `game_over` 下发，
  `review` 带每张图的底图与补丁，供结算页回看

补丁位置是**有意公开**的（见 §3.5），这一点由
`test_patch_positions_are_deliberately_public` 记录下来，
以免以后有人误以为是漏洞又"修"回去。仍然成立的不变量是：
别人的进度里不含任何位置信息，且服务端按框校验点击。

### 计时器

沿用仓库既有的 `pending_timeout` 模式（与 `six_nimmt` / `fake_artist` 一致）：
状态里写入 `pending_timeout = {"at_ms": ...}`，游戏模块提供
`FindDiffGame.resolve_timeout(state, now_ms)`，并在 `FindDiffGame.SERVER_HOOKS` 里声明
`GameTimer("pending_timeout", pending_timeout_deadline, _resolve_timeout)`。
`app.py` 的通用调度器 `_schedule_game_timers` 在每次广播状态时统一装载，
不再为每个游戏单独维护 `Room.*_timeout_at_ms` 字段和 `_schedule_<game>_timeout` 函数。

### 素材路由

`FindDiffGame.SERVER_HOOKS.register_routes` 在游戏模块内注册
`/static/find_diff` → `.find_diff/` 的 `StaticFiles` 挂载（早于共享 `/static` 挂载）。

## 5. 前端

`static/games/find_diff.{html,css,js}`，通过 `GAME_ASSETS` 按需加载，
共用 `static/games/shared_help.js` 的 `obgCreateHelp` / `obgCreateExplain`。

### 布局

- **不建根容器**：模板内容直接进房间面板，样式挂在 `#findDiffPanel` 上。
- 状态条一行：自己的计时（最大最醒目，**它就是分数**）、第几张图、还剩几处、
  整局剩余时限、场景名、布局切换按钮。
- 进度条一行：每位玩家一个 chip，完赛的直接显示用时，未完赛的显示 `📷k/5 🎯j/3`。
- 主体是自己的两张图。桌面端默认左右并排，≤760px 默认上下堆叠，按钮可手动覆盖。
- 每张图外框锁 `aspect-ratio: 4/3` 并用 `object-fit: fill`（底图本身就是 4:3），
  所以**图上没有任何信箱边**，点击坐标换算是纯线性映射。
- **桌面端按高度收**：`max-width: min(100%, calc((100vh - 230px) * 4 / 3))`。
- **手机端按宽度收**：宽度优先，不设高度上限，页面允许纵向滚动。
  早期版本在手机上也套了高度上限，结果 320×568 下两张图各只剩 212px 宽，
  那个尺寸根本找不到差异——对找茬来说图片尺寸就是可玩性本身。
- B 框多一层 `.find-diff-patches`，把本局补丁按 `at`/`size` 的百分比 absolutely
  叠在底图上；A 框不叠任何东西。两框共用同一张底图，浏览器只下载一次。
- 标记框和序号标签是**兄弟节点**而不是父子：窄框里放子标签会让框报横向溢出。
  标签渲染后按外框宽度夹取，靠右边缘的标签会被拉回框内。
- 结果面板一旦出现就**隐藏题板**：此时玩家的 `level` 已是 null，
  继续显示旧图只会让人困惑，空间让给答案画廊。

### 交互

- **区分滚动与点击**：`pointerdown` 记起点，`pointermove` 超过 12px 就取消这次点击，
  `pointerup` 时超过 900ms 也不算点击。区域外 `pointerleave` / `pointercancel` 结束手势。
- 点击后立刻在点击处画一个短暂的涟漪，告诉你"这一下服务器收到了"。
- 被锁住时状态行显示剩余秒数，并且前端直接不再发送 `guess`。
- 计时器每 100ms 刷新，用 `server_now_ms` 算时钟偏移，精确到 0.1 秒。
- 结算页的答案用**缩略图画廊**呈现，每关并排展示 A（干净底图）与 B（叠了补丁、
  红框标出 3 处答案），标题还列出每处差异的物件名与类型——只看 B 是看不出
  差异到底是什么的。
- `Continue` / `Play Again` 有乐观锁，双击不会发两次。

### Help / Explain

- Help 四个章节：怎么玩 / 计时与排名 / 时限与结束 / 找茬技巧，中英双语，
  `basic` 三句话讲清靠什么赢、每回合做什么、重点是什么。
- Explain 覆盖状态条四个指标、进度条、图片、提示行、日志。
- 文案里用到的 emoji 都写成 名字(emoji) 形式，并且不使用分号串联短句
  （`tests/test_help_contract.py` 的 R2/R4 会检查）。

## 6. 接线清单

`game/find_diff.py` → `game/definitions.py`（import + `register_game`，
`turn_mode="simultaneous"`）→ `game/__init__.py`（import + `__all__`）→
`game/tags.py`（`("filler", "puzzle")`）→ `scripts/gen_dev_order.py` →
`static/games/find_diff.{js,css,html}` → `static/game_assets.js` →
`static/index.html`（面板 + Help/Explain 按钮 + `game_assets.js?v=`）→
`static/app.js`（`renderGameState` 分发；面板显隐由 `GAME_ASSETS` 驱动）→
`static/room.js`（`GAME_WEIGHT`）→ `app.py`（静态挂载 + 计时器）→
`tests/test_find_diff.py`。

`STRATEGIC_AI_GAME_IDS` **不**加入 `find_diff`（bot 只是随机猎人）。

## 7. 测试

```bash
python3 -m unittest tests.test_find_diff
python3 -m unittest tests.test_game_dev_order tests.test_ai_metadata tests.test_game_tags \
  tests.test_game_updated_at tests.test_frontend_style_assets tests.test_help_contract \
  tests.test_game_picker_contract
node --check static/games/find_diff.js
```

`tests/test_find_diff.py`（27 项）用合成关卡池覆盖：素材缺失时报错、
随机抽题确实是子集且多次开局不同、池子不够时按池子上限截断、
命中只推进自己、找齐自动换图、玩家互不干扰、完赛记录用时、
全员完赛才结束、点已找到的位置不罚、点错只锁时间、stale level 拒绝、
超时后的点击直接收尾、超时按进度排名、未完赛按找到数排序、同分并列、
全员 continue 才结算、Play Again 重新发牌、序列化往返、bot 行为、
未知玩家与非法 schema 拒绝、别人的标记不外泄。

另外 2 项针对 §3.7 的间距：每局发出来的差异两两间距都不小于阈值，
以及一个手工构造的「有一对框相距 0」的关卡永远不会被抽中那一对。
再加上 2 项针对 §3.6 的预热：下一张底图会被下发且一定是 _a.jpg 而不是补丁，
最后一张不带该字段。
最后一张不带该字段。再加上 5 项针对 §3.5 的下发：
payload 里）、补丁几何完整覆盖它代表的框、发牌过程**不写任何文件**且模块不导入 PIL、
review 带同一批补丁、补丁位置是公开的但越界点击仍然判错。
测试用临时目录生成真实的底图与补丁文件，所以断言的是真实资产。

## 8. 已知限制

- **没有"删掉一个东西"这种差异**，原因见 §3.2。
- 素材不在版本库里，新环境必须先跑生成脚本。
- **服务端不再需要 Pillow**（`requirements.txt` 里的 Pillow 只被 `scripts/` 的生成脚本使用）。
- **答案位置会下发到客户端**，见 §3.5，这是接受的取舍而非漏洞。
- 旧的 `.find_diff/rounds/` 缓存目录不再产生，历史遗留可直接删。
- 关卡数量取决于生成成功率；`build` 逐关容错。实测 32 个场景里
  `bike_shop` 第一版失败（轮组和车架互相遮挡，抠图后不足 5 个可用物件），
  改写提示词强调物件彼此留空隙后重做通过。
- `.find_diff/work/` 约 530 MB 中间产物，全部在 `.gitignore` 内，可直接删。
- **没有跑真实双客户端 Socket.IO 对局**，也没有在真实房间里等满一次总时限；
  计时器路径只有单元测试和 Python 端整局模拟覆盖。
- 没测平板宽度、横屏手机、真机触摸手势。

## 9. UI 验收

`tests/find_diff.browser.cjs` 用 playwright-core + 本机 Chrome 渲染合成 view，
**直接读 `.find_diff/manifest.json` 取一关真实素材**，所以浏览器是真的在叠真实补丁。
在 1440 / 1024 / 390 / 320 四个宽度各跑
**racing / finished / results / game_over** 四种状态，逐项断言：

- 页面无横向滚动、面板内无横向溢出、无兄弟节点重叠、无文字被容器裁掉
- 按钮高度 ≥ 28px
- 底图完全填满画框（保证点击坐标是线性映射）
- `racing` 时题板可见、有 2 个标记和 2 个标签、结果面板隐藏
- **B 框叠了 3 个补丁，全部加载成功、全部落在画框内、没有塌成零尺寸；A 框补丁数为 0**
- **慢网络探针**（冷缓存 + 补丁延迟 600 ms）：加载期间补丁数恒为 0、底图 src 恒为 null、
  画框恒为 hidden，且最终收敛到完整状态——即换图不会一帧一帧地穿帮
- 结算回看每关必须给出 **2 张图（A 与 B）**，标签顺序为 A,B,A,B，且 B 那一侧带齐补丁
- 其余三态题板隐藏、结果面板可见；`results` / `game_over` 有 3 行排名
- 没有控制台报错与 404（`/favicon.ico` 除外）

```bash
python3 -m uvicorn app:app --port 8796 &
ROOM_TEST_URL=http://127.0.0.1:8796 \
PLAYWRIGHT_MODULE=/Users/minimax/pw-tools/node_modules/playwright-core \
node tests/find_diff.browser.cjs
```

截图落在 `tmp/find_diff_ui/`。这套断言抓到过的问题包括：
标记名字被外框裁掉、布局按钮只有 24px、矮屏把图片压到 212px、
A/B 角标在浅色主题下深字压深底看不见、
以及 `.find-diff-result { display: flex }` 覆盖了 `[hidden]`
导致结果面板一直显示、题板永远不隐藏。
