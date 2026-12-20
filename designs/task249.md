# Task 249 · 阿瓦隆（The Resistance: Avalon）发牌与流程推进

## 目标与范围

- 为真人牌桌提供《阿瓦隆》的**发牌、夜晚信息分发、流程推进与规则校验**。
- **不实现发言环节**：系统不采集音频，不识别或裁决发言内容，不替玩家推理。讨论请线下或用外部语音完成。
- 支持 5–10 人。梅林(🔮)与刺客(🔪)必定在场，可选角色为派西维尔(⚜️)、莫甘娜(🐍)、莫德雷德(👑)、奥伯伦(👻)，另加湖中女神(🌊)开关。
- 游戏 id：`avalon`；面板 `avalonPanel`；前端脚本 `static/games/avalon.js`，提示引擎 `static/games/avalon_hints.js`。

## 规则实现

数值表与胜负条件按官方规则书核对（中文译名取官中规则书）。

| 人数 | 邪恶席位 | 五次任务人数 | 第 4 次任务所需失败牌 |
| --- | --- | --- | --- |
| 5 | 2 | 2 / 3 / 2 / 3 / 3 | 1 |
| 6 | 2 | 2 / 3 / 4 / 3 / 4 | 1 |
| 7 | 3 | 2 / 3 / 3 / 4 / 4 | 2 |
| 8 | 3 | 3 / 4 / 4 / 5 / 5 | 2 |
| 9 | 3 | 3 / 4 / 4 / 5 / 5 | 2 |
| 10 | 4 | 3 / 4 / 4 / 5 / 5 | 2 |

- 可选角色各自替换同阵营的一个普通席位；邪恶可选角色数不得超过该人数的邪恶席位减一（刺客占一席）。
- 5 人局启用派西维尔时必须同时启用莫甘娜或莫德雷德，否则派西维尔会直接认出梅林。
- 组队投票严格过半通过，平票否决。同一轮第 5 次组队被否决，邪恶阵营获胜。
- 好人不能打出失败牌（服务器拒绝，状态不变）。
- 三次任务失败邪恶获胜；三次任务成功后进入刺杀阶段，刺客从好人中指认梅林，刺中邪恶胜，刺错好人胜。
- 湖中女神：首任领袖的前一座位持有；第 2、3、4 次任务结束后各用一次；持有者查验一人的阵营，结果仅本人可见，随后持有权交给被查验者；担任过湖中女神的人不能再被查验。

## 阶段流转

`setup`（1 号位配置并发牌）→ `night`（各自查看身份并确认）→ `propose`（领袖组队）→ `team_vote`（全员秘密投票）→ `team_vote_review`（公开票型并暂停）→ `quest`（队伍成员秘密出牌）→ `quest_review`（公开失败牌数量并暂停）→ 可选 `lady` → 下一轮 `propose` …… → `assassination` 或终局 → `final_review`（公开全部身份，全员确认）→ `game_over`。

每个阶段切换都会递增 `window_id`，旧阶段的请求会被拒绝。暂停点（`team_vote_review`、`quest_review`、`final_review`）都需要全员确认后才继续。

## 隐私

- `get_public_view` 只下发公开字段与本人私密信息：
  - 夜晚信息：梅林见除莫德雷德外的邪恶玩家；派西维尔见梅林与莫甘娜（顺序在发牌时洗匀，无莫甘娜时只见梅林）；邪恶互认但奥伯伦例外；互认只给 `player_id`，不给具体角色。
  - `percival_candidates` 不进入公开视图，避免泄露梅林与莫甘娜。
  - 组队投票在全员提交前只公开“谁已提交”，提交后公开票型。
  - 任务牌只公开失败/成功数量，绝不下发谁打了什么；结算后清空 `quest_votes`。
  - 湖中女神结果只写入持有者的 `lady_results`，公开日志只记“谁查验了谁”。
  - 刺杀阶段公开视图把 `current_turn` 置空，避免暴露刺客身份；非刺客没有合法操作。
- 前端私密面板默认遮盖，`Reveal` 后显示，切换阶段、按 `Hide` 或页面隐藏时重新遮盖。

## 服务器钩子

`AvalonGame.SERVER_HOOKS` 声明：`hide_bot_activity=True`、`bot_action_visibility="type"`、`active_game_guard="unfinished"`、`blocks_save_download=True`、`blocks_room_load=True`、`deserialize_on_load=True`、`restore_for_reconnect=True`、`requires_confirmed_end_to_reopen=True`、`notify_confirmed_end=True`。`app.py` 没有按游戏 id 分支。

## 前端

- `static/games/avalon.html`：Hint(💡)/Help/Explain 按钮与面板模板。
- `static/games/avalon.js`：任务轨道、座位区、阶段提示、操作区、私密面板、公开日志。座位原地确认用于湖中女神与刺杀；领袖组队为多选后提交。
- `static/games/avalon.css`：深色牌桌主题；≤1050px 四列座位，≤650px 三列，≤359px 两列。
- `static/games/avalon_hints.js`：`avalonHints.build(view, lang, options)`，只使用本人夜晚信息与公开记录，给出带优先级和理由的建议。
- 接线：`GAME_ASSETS["avalon"]`、`index.html` 的 header/panel/option、`app.js` 的 `renderGameState` 分发、`room.js` 的 `GAME_WEIGHT`（1.74，BGG 对象 128882）、`game/tags.py`（`bluffing`）。

## 机器人

仅用于调试，不加入 `STRATEGIC_AI_GAME_IDS`（Select Game 不标 🤖）。默认行为：按推荐配置发牌、按座次取前 N 人组队、一律同意、邪恶打失败/好人打成功、湖中女神与刺杀取首个合法目标。

## 测试

- `tests/test_avalon.py`：人数表、配置校验、夜晚信息隐私、组队与隐藏票、投票阈值与五次否决、任务隐私与双失败牌、湖中女神、三次失败、刺杀、存档往返与篡改拒绝、schema/过期请求、全机器人终局。
- `tests/test_avalon_integration.py`：目录元数据、按观看者下发的私密视图、非法操作（含 schema bypass）、存档下载/载入拦截、冷/热重连、机器人进度不泄密、终局全员确认后才能重开。

## 已知取舍与未做

- 不含发言、语音与计时器。
- 主界面游戏文案为中文（与狼人杀一致），Help/Hint/Explain 中英双语；非游戏通用按钮保留英文。
- 派西维尔看到的梅林/莫甘娜顺序由发牌时洗牌决定并保存在服务端，公开视图不可见。
- BGG 权重通过 `api.geekdo.com` 的 dynamicinfo（objectid 128882）取得，网页抓取被 Cloudflare 拦截。
