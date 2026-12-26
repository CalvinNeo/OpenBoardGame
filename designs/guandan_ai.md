# Guandan AI Notes

Runtime reviews, rule fixes, benchmark outcomes, and current optimization priorities are consolidated in [guandan_ai_review.md](guandan_ai_review.md). This document remains an architecture and experimental training guide; it does not establish NN strength or validate the historical training targets.

Paired evaluation with recorded source hashes and direct Git-blob baseline loading is available in
`scripts/benchmark_guandan.py`. See [usage and evaluation limits](guandan_benchmark.md)
and the [source audit / improvement plan](guandan_ai_review.md) (Chinese).

## Current Bot Modes

Guandan currently supports three bot modes in Room config (a separate room Agent can also take over selected bot seats; see Agent Bot below):

- `auto`
  Uses the existing search stack.
  Early and mid game mainly rely on heuristic + MCTS.
  Endgame can switch to minimax.

- `heuristic`
  Forces heuristic decision making only.
  This is useful for debugging and ablation.

- `nn`
  Uses the trained neural network checkpoint to score candidate actions.
  If the checkpoint cannot be loaded, it falls back to heuristic.

Room UI:

- In the Guandan room config card, choose `Bot Mode`.
- If `NN` is selected, choose a checkpoint from the `NN Checkpoint` dropdown.
- The dropdown is populated from `assets/guandan/checkpoints`.

Checkpoint API:

- Frontend fetches `/api/guandan/checkpoints`.
- Supported file suffixes are `.pt`, `.pth`, `.ckpt`, `.bin`.


## Agent Bot (Room Agent Drives A Bot Seat)

Guandan can hand a bot seat to the room Agent instead of the rule-based AI. One bot = one agent:
each seat has its own role (`bot_seat_0` … `bot_seat_3`), its own recorded session, and its own memory.

Enabling:

- Set `bot_mode` to `agent` in the Guandan config card (Bot Mode: Auto / Heuristic / NN / Agent). Every bot seat is then driven by its own agent; any other mode leaves all bots on the rule-based AI.
- Guandan owns the room's Agent switch: picking Agent turns the room Agent on, picking a rule-based mode turns it off (the shared Room Control row is hidden for Guandan). It needs Agent settings under Settings > Agent.
- `start_guard` blocks Start when Bot Mode is Agent but the room Agent is off or has no credentials.
- Scope: the agent decides `play` / `pass` only. Tribute, return-tribute, `next_round`, and a forced pass (no legal play) stay on the rule-based bot and cost no model call.

Reply contract (`AGENT_BOT_SCHEMA`, structured JSON, validated by the shared agent runtime):

| field | meaning |
|---|---|
| `analysis` | optional, private: the bot's quantitative read of the hand (situation, card-reading inference, what others will likely play next, at least two candidate options compared, conclusion); asked for first so the model reasons before it decides; never stored in memory and never shown |
| `decision` | `action` (`play`/`pass`), `option_id` or `card_ids`, `reason` |
| `strategy` | current strategy: `name`, `summary`, `priorities` |
| `strategy_history` | strategies used so far; each change adds an entry with `change_reason` |
| `game_history` | the agent's record of the current game (`round`, `note`) |
| `play_reasons` | why this bot played each of its own turns (`round`, `turn`, `action`, `reason`) |

Input context (`_agent_context`), built from the seat's public view only:

- own hand, level rank, team levels, seats/teams/hand counts, finish order
- current trick to beat, this trick's plays, public trick history of the round, earlier round summaries
- numbered legal options from `_list_hint_options` (thinned to 72: plays that match a group of the hand plan and bombs are kept first, then both ends of long groups); raw `card_ids` are also accepted and validated
- `previous_output`: the bot's whole last JSON, so strategy, strategy history, game history, and play reasons carry into the next turn
- `applied_history`: what the server actually executed, including `by_agent=false` when a reply was replaced
- `hand_plan`: server-computed hand structure, so the model does not count cards itself (`min_turns` from `partition_hand`, readable `suggested_groups`, `level_cards`, `wilds`, `jokers`, `bombs`)
- `hand_plan.plan_turns`: group count of the feasible partition the server found (`min_turns` stays its lower bound, which is optimistic when the bounded search is incomplete)
- per-option planning facts: `on_plan` (the play is exactly one group of the current plan), `plan_damage` (plan groups the residual hand can no longer complete), `turns_after` (lower bound on plays left after this option; optimistic, secondary), `breaks_bomb`, `control_used` (level cards and jokers spent), `finishes`
- per-option card-reading facts: `stronger_unseen` (stronger same-type plays still possible in the unseen pool), `risk_same` / `risk_bomb` (estimated chance an opponent can beat the play with the same type / a bomb, from unseen counts and opponent hand sizes; they lean high and are for ranking options, not exact odds)
- `inference`: card counting and per-seat reading from public information only — `unseen_total`, `unseen_by_rank` (other seats' remaining cards), `unseen_level_cards`, `unseen_wilds`, `unseen_jokers`, `unseen_fives` / `unseen_tens` (straight nodes), `top_unseen` (strongest unseen single / pair / three, bomb-capable ranks, straight-flush and heavenly flags), `opp_bomb_prob`, `low_straight_possible` / `high_straight_possible`, and `players[]` (per seat: relation, hand count, report shape, plays this round, passes, `no_above` pass limits with readable labels, `beats_current`, `p_holds_any_key`)
- `situation`: public facts of this decision, so the model need not infer them — `mode` (`lead`/`follow`), `trick_owner`, `pending_after_you` (players who still act before the trick can end), own and table hand counts, `outside_control` (the 12 level cards and jokers minus the bot's own and the played ones), and `alerts` (a finishing play, a short opponent, a finished teammate / 接风 seat, thin outside control)
- `reference`: the rule-based hint (`_suggest_hint_cards`) when it names one of the listed options on a response; advisory, never enforced

The request is cached per decision (`_AGENT_REQUEST_CACHE`, keyed by seat, decision key, hand and trick signature, roster counts, memory, and history length) because building it costs one bounded partition per option. `public_control_played` gives the level cards, wilds and jokers already played this round.

Prompt structure:

- `AGENT_RULES` (system prompt) carries the rules (including 接风 and the 12 control cards in two decks), a first-principles section (team ranking order, turns versus control, lead/follow asymmetry, control-card discipline, teammate play, endgame, card reading), a "how to read State" section, a "读牌与推断" section (card counting, `top_unseen`, per-seat reading, 行牌逻辑, next-play prediction), and a step-by-step decision procedure with four branches:
  - A 领出流程: zero-cost shedding by `on_plan`, least `risk_same` inside a class, 卡下家 (do not feed a short downstream opponent a type he can answer), and "情况不明，对子先行" when the hand is scattered without recovery cards.
  - B 跟牌·队友领先: pass by default; take over only to finish or to run out immediately.
  - C 跟牌·对手领先: take control only on a short opponent, a follow-up run-out, a zero-cost play, when last to act, or to 顶上家.
  - D 报牌应对: what a seat's remaining count (1–10) usually means and how to lead, follow, feed, or bomb against it.
  It also states bomb discipline (炸弹三问, 小炸抢权大炸留, 炸九不炸十 / 炸七不炸八 / 炸五不炸四 / 六必治 / 枪不打四 as experience, not law), control-card discipline, teammate play (顶上家、卡下家、送对家), hand-building and strategy rules, endgame, and common mistakes, and asks for `analysis` before `decision` and for `strategy` to cite the inference.
- `_agent_prompt` (per turn) renders the situation block and the card-reading block, names the branch that applies with a one-line reminder, and repeats the output contract. The reason in `decision` / `play_reasons` stays public; hand details belong in `analysis`.
- Structure signals come from the server partition (`on_plan`, `plan_damage`), not from `turns_after` alone: `min_turns` / `turns_after` are lower bounds from a bounded search and are often flat on a full hand, so the prompt tells the model not to lead with the smallest `turns_after`.
- Risk estimates saturate early (with 81 unseen cards almost every play has `risk_same` near 1 and `opp_bomb_prob` near 1); the rules tell the model to rely on turns, control discipline, and structure until the opponents' hands shrink.

Tutorial sources used for the decision procedure (experience heuristics; this project's rules stay authoritative, and the numbers in `State` override the catchphrases):

- [Pagat: Guan Dan](https://www.pagat.com/climbing/guan_dan.html) — partnership aim, strong-hand attack vs weak-hand support, deductions from what seats lead or play
- [吉良手记：掼蛋笔记01（基本玩法与组牌原则）](https://www.jizhao.ca/guan-dan-notes-01) and [笔记07（出炸原则）](https://www.jizhao.ca/guan-dan-notes-07)
- [掼蛋大师：如何推测对手剩余手牌](http://guandanmaster.org/strategy/reading-opponents.html)
- [掼蛋研习社：精准投弹（第十五期）](https://www.toutiao.com/article/7588046955801035298) and [炸弹出牌逻辑深度解析（第七期）](https://www.toutiao.com/article/7568760063737790976) — 炸九不炸十、炸七不炸八、炸五不炸四、六必治
- [掼蛋研习社：报牌 1–5 张全解析（第十六期）](https://m.toutiao.com/article/7592164277177123371)
- [易有料：掼蛋完整实战技巧](https://h5detail.yiyouliao.com/rivers/newsfeed/1536235174142947329/ID3G4HUO3IWZ5AT.html) and [掼蛋对家配合技巧](https://h5detail.yiyouliao.com/rivers/newsfeed/1536235174142947329/ID2BCQHUJSJ7LQH.html) — 谁打谁收、情况不明对子先行、枪不打四、顶上家 / 卡下家 / 送对家
- [今日头条：掼蛋对家主攻、本家助攻的简单打法](https://m.toutiao.com/article/7642207010532688393) and [怎样才能成为掼蛋高手（五）](https://www.toutiao.com/w/1830198035815491/)
- [喜马拉雅：第 8 集·实用记牌方法](https://m.ximalaya.com/sound/979061006) — 王 / 级牌 / A / K, 5 和 10 节点, 断张, 炸弹存量

Memory:

- stored in game state under `agent_bots[player_id]` (`seat`, `decisions`, `memory`, `applied`), so it survives save/restore
- each turn merges the model's reply with the stored history (entries the model dropped are kept; lists are capped at strategy history 10, game history 24, play reasons 40, applied 60)
- if the reply has no `play_reasons` entry for the current round/turn, the server appends one from the executed action
- the memory is private: it is not in `get_public_view` and not in Download Memories

Legality and fallback:

- an illegal decision (unknown option, cards not in hand, a combo that does not beat the trick, pass on a lead with no named play) is replaced by the cheapest legal non-bomb option, or pass; a reply that names a play but says `pass` on a lead uses that play
- a `play` must name `option_id` or `card_ids`, so an empty play is rejected by the schema and retried by the runtime instead of falling back
- the replacement is recorded as `by_agent=false` with a note, fed back in `applied_history`, and logged with what the agent asked for
- removing the Agent mid-turn uses the same safe action through the role fallback; later turns return to the rule-based bot
- every applied play publishes one public reason (`method: "agent"`) into Bot Explain, so clicking the play shows the reason the agent gave for that play; a fallback shows its note instead

Privacy and cost:

- prompts contain only the bot's own hand plus public information; other hands, `seen_cards`, `known_card_owners`, and other bots' explanations are never sent
- the per-play reason is public through Bot Explain; the strategy, the histories, and the bot's hand stay private
- the hook declares no `sponsor_id`: the player who supplied the Agent credentials pays for the model and accepts that each agent-bot prompt carries that bot's own hand (the same trade-off as the D&D DM seat and AI Dixit)
- each role records at most 12 decisions for replay (`AgentRole.max_decisions`), because replies carry their own running history

Isolated benchmark runtime:

- `game/guandan.py` imports `game.agent_runtime` lazily. The benchmark's isolated policy runtime captures only the rules modules, so there the hooks expose no agent roles.

Tests: `tests/test_guandan_agent.py` (roles/hooks, schema, request targeting, privacy, apply/fallback, memory carry-over, situation block and branch prompt, `on_plan`/`plan_damage` option flags, unseen-pool inference and option risks, per-seat reads with report shapes and pass limits, private `analysis` field, room runner, isolated-runtime import).


## Current Checkpoint Location

Default checkpoint path:

```text
assets/guandan/checkpoints/guandan_nn.pt
```

Any checkpoint placed under:

```text
assets/guandan/checkpoints/
```

should appear in the Room dropdown after refresh.


## How To Train The First Model

Training entry:

```bash
python3 -m game.guandan_nn_train --help
```

Requirements:

- `torch` must be installed in the Python environment used for training.
- Example device values:
  - Apple Silicon: `--device mps`
  - NVIDIA CUDA: `--device cuda`
  - CPU fallback: `--device cpu`

### Smoke Test

Use this first to confirm training runs end to end:

```bash
python3 -m game.guandan_nn_train \
  --teacher heuristic \
  --bootstrap-episodes 8 \
  --epochs 1 \
  --save-checkpoint assets/guandan/checkpoints/guandan_nn_smoke.pt
```

### First Usable Model

Recommended starting command:

```bash
python3 -m game.guandan_nn_train \
  --teacher bot \
  --bootstrap-episodes 200 \
  --epochs 6 \
  --self-play-iterations 3 \
  --self-play-episodes 24 \
  --self-play-epochs 2 \
  --batch-size 64 \
  --save-checkpoint assets/guandan/checkpoints/guandan_nn_v1.pt \
  --device mps
```

Adjust `--device` based on machine.


## Current Training Script Behavior

Training script file:

```text
game/guandan_nn_train.py
```

Current pipeline:

1. Generate bootstrap examples from a teacher.
2. Re-score many training decisions with a lightweight search pass.
3. Train a policy-value network on those examples.
4. Run self-play data generation.
5. During self-play, the default mode is now `model_search`, not plain greedy NN moves.
6. Build policy targets directly from the search visit distribution.
7. Continue training on the expanded dataset.
8. Save a checkpoint.

Current reanalysis behavior:

- default `--policy-target-source search`
- if candidate count is small and the state looks like endgame, use minimax scores
- if candidate count is small and the state passes the normal MCTS gate, use low-budget MCTS scores
- otherwise fall back to heuristic scores

This means the policy target is no longer just “what the teacher picked”.
It is now usually a soft distribution built from search-improved candidate scores when search is cheap enough.

Self-play search behavior:

- bootstrap can still use `bot` / `heuristic` / `random`
- self-play now defaults to `--self-play-policy search`
- the current NN supplies priors and leaf values
- root search runs a lightweight PUCT-style bandit over legal actions
- rollout decisions are also chosen by the current NN
- training target is the normalized visit distribution from that search

Loss behavior:

- ordinary heuristic/bootstrap samples still use a mixed hard-target + soft-target loss
- search-reanalysis samples lean more toward the soft target
- `model_search` self-play samples now heavily weight the visit-distribution target instead of mainly imitating the single sampled move

This is still lighter than full AlphaZero, but it is an actual self-improving loop now:

- teacher only bootstraps the first model
- later policy targets can come from NN-guided search instead of teacher labels

Teacher options:

- `bot`
- `heuristic`
- `random`

Important flags:

- `--bootstrap-episodes`
- `--bootstrap-cache`
- `--epochs`
- `--self-play-iterations`
- `--self-play-episodes`
- `--self-play-epochs`
- `--self-play-cache-dir`
- `--batch-size`
- `--save-checkpoint`
- `--load-checkpoint`
- `--dataset-in`
- `--dataset-out`
- `--teacher-mix`
- `--temperature`
- `--policy-target-source`
- `--reanalysis-candidate-cap`
- `--reanalysis-mcts-sims`
- `--reanalysis-mcts-depth`
- `--reanalysis-mcts-tree-ply`
- `--reanalysis-mcts-reply-width`
- `--reanalysis-mcts-risk-lambda`
- `--reanalysis-minimax-depth`
- `--reanalysis-minimax-width`
- `--self-play-policy`
- `--model-search-sims`
- `--model-search-depth`
- `--model-search-c-puct`
- `--model-search-dirichlet-alpha`
- `--model-search-dirichlet-epsilon`
- `--model-search-rollout-temperature`
- `--quiet`

Cache behavior:

- `--bootstrap-cache path.jsonl`
  If the file exists, bootstrap examples are loaded and bootstrap generation is skipped.
  If the file does not exist, bootstrap examples are generated once and then saved there.

- `--self-play-cache-dir some_dir`
  Each self-play iteration is cached separately as:
  `self_play_iter_001.jsonl`, `self_play_iter_002.jsonl`, ...
  If an iteration cache already exists, collection for that iteration is skipped and the cached examples are reused.

This is useful when:

- bootstrap generation is expensive and you want to reuse it across many training runs
- a long self-play training job is interrupted
- you want to rerun only the optimization/training part without regenerating the same data


## Current Progress Output

The training script now prints progress by default.

It reports:

- bootstrap progress by episode
- current example count
- elapsed time
- ETA
- per-epoch train loss / policy loss / value loss / accuracy
- self-play collection progress
- checkpoint save path

To disable progress logs:

```bash
python3 -m game.guandan_nn_train ... --quiet
```


## Current NN Design

Current inference/training code is still relatively simple.

### Input Style

The model uses hand-engineered features:

- `state_features`
- `action_features`

It does not yet encode raw cards as token sequences with a dedicated card encoder.

### Network Shape

The network is a small policy-value MLP:

- state encoder
- action encoder
- joint interaction block
- policy head
- value head

This is lightweight and easy to train, but it is still much closer to a structured tabular model than to a modern card-game neural policy.

### Training Targets

Current training is now based on:

- teacher-generated trajectories
- search-improved soft targets over candidate actions
- round outcome style value targets

This still inherits some teacher bias in the bootstrap stage, but once self-play starts, the label source can shift toward the NN-guided search policy rather than teacher choices.

Search target source selection:

- `heuristic`
  Always build policy targets from heuristic candidate scores.

- `search`
  Prefer search-based candidate scores when the branch factor is small enough.
  Endgame uses minimax more often.
  Midgame uses a small MCTS pass when the normal MCTS gate says the state is worth searching.

### Inference Usage

Current `nn` mode scores candidate actions and picks the top result.

It does not yet serve as a full AlphaZero-style search prior/value model inside MCTS.


## Current Limitations

The current NN is useful as an experimental path, but it has several clear limits:

- It learns mostly from teacher behavior, so it can inherit teacher mistakes.
- `Pass` and low-information actions may be overrepresented in training data.
- The value target is still coarse.
- The model input is not yet rich enough to represent card structure naturally.
- The NN is not yet deeply integrated with MCTS.
- Paired evaluation with pinned source identities is available; a held-out tactical corpus
  and a multi-opponent checkpoint league remain future work.


## Recommended Next Steps

These are ordered by expected engineering value, not by novelty.

### Priority 1: Build A Stable Benchmark Set

Before making the network more complex, build a benchmark of bad cases.

Suggested categories:

- too eager to `Pass`
- over-bombing
- breaking strong structure
- suppressing partner incorrectly
- bad opening leads
- wasting control cards

Reason:

- Without a stable benchmark, it is hard to tell whether a new model is actually stronger or just different.


### Priority 2: Improve Training Targets

Current target quality is still the main bottleneck.

Recommended improvements:

- train on top-k search preferences instead of only the single chosen action
- store a soft target distribution over candidate actions
- keep richer search scores, not only the winner
- refine value targets beyond a single coarse outcome

Better value targets can include:

- team finish quality
- estimated turns to go out
- initiative/control retention
- preservation of key control cards

Reason:

- This usually improves strength more than simply increasing hidden size.


### Priority 3: Rebalance The Dataset

The dataset should not be dominated by easy or low-signal decisions.

Suggested reweighting:

- upweight cases where `Pass` is wrong
- upweight anti-bomb discipline cases
- upweight anti-fragmentation cases
- upweight partner-coordination cases
- downweight trivial forced actions

Reason:

- Many current AI problems are really data distribution problems.


### Priority 4: Upgrade The Input Representation

Move from flat handcrafted vectors toward card-aware encoders.

Possible upgrades:

- encode hand cards as card tokens
- encode current trick cards as tokens
- encode seen cards / memory cards as tokens
- encode candidate action cards as tokens
- use a small DeepSets or lightweight Transformer style architecture

Also explicitly encode structural membership:

- whether a card belongs to a pair
- whether it belongs to a triple
- whether it participates in a straight
- whether it participates in a bomb
- whether playing it breaks the best decomposition

Reason:

- Guandan is highly structure-sensitive.
- Flat aggregate features are often not expressive enough.


### Priority 5: Move Toward Real NN + Search Integration

Longer term, the better route is:

- use policy head as MCTS prior
- use value head for leaf evaluation
- train on search-improved policy targets

That is much closer to AlphaZero style training than the current setup.

Current state is better described as:

- teacher/self-play data collection
- plus search-improved policy targets
- plus NN-guided self-play search

not yet true AlphaZero-style training.


### Priority 6: Build League Evaluation

Evaluate every new checkpoint against:

- previous NN checkpoints
- heuristic bot
- auto bot
- selected fixed benchmark states

Track:

- win rate
- team finish quality
- benchmark pass rate
- benchmark mistake categories

Reason:

- Self-play alone can drift.
- A league prevents silent regressions.


## What Not To Do First

These are probably not the highest-value first moves:

- blindly making the network much bigger
- adding many more layers first
- adding complicated RL losses before fixing targets
- chasing a larger model before building benchmark coverage

Reason:

- The current bottleneck is more in data quality, targets, and evaluation than in raw parameter count.


## Suggested Roadmap

### v2

- benchmark suite
- top-k soft targets
- dataset reweighting

### v3

- richer value heads
- stronger structural features
- better checkpoint-vs-checkpoint evaluation

### v4

- card-token encoder
- NN-guided MCTS
- search-improved training targets


## Short Summary

If only one next step should be chosen, the best order is:

1. build benchmark cases
2. improve labels and value targets
3. rebalance the dataset
4. then upgrade the model architecture

That is likely to improve actual playing strength more than simply scaling the current network.
