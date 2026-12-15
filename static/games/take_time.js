(() => {
    "use strict";

    const panel = document.getElementById("takeTimePanel");
    const header = document.getElementById("takeTimeHeaderActions");
    const hintButton = document.getElementById("takeTimeHintBtn");
    const helpButton = document.getElementById("takeTimeHelpBtn");
    const explainButton = document.getElementById("takeTimeExplainBtn");
    const dialog = document.getElementById("takeTimeDialog");
    const dialogTitle = document.getElementById("takeTimeDialogTitle");
    const dialogBody = document.getElementById("takeTimeDialogBody");
    const dialogClose = document.getElementById("takeTimeDialogClose");
    const clocksButton = document.getElementById("takeTimeClocksBtn");
    let choosingClock = false;
    let view = null;
    let version = null;
    let selectedCard = null;
    let selectedSegment = null;
    let pending = false;
    let pendingTimer = null;
    let returnFocus = null;
    let planOpen = false;
    let logOpen = false;
    let tipAnchor = null;
    let tipTimer = null;
    let tipHideTimer = null;
    let touchStart = null;
    let inputKind = "mouse";
    const tip = document.createElement("div");
    tip.id = "takeTimeImmediateTip";
    tip.className = "take-time-tooltip";
    tip.hidden = true;
    document.body.append(tip);

    const explanations = {
        card: ["Your cards", "太阳 Solar(☀️) 和月亮 Lunar(🌙) 各有 1–12；未知数值(?) 在 Ready 前隐藏。点击选择一张自己的牌，再选择时段。暗置后仍可查看自己的牌；仅自己可见(🔒)，公开可见(👁)。灰色牌暂时不可出，可能尚未轮到你，或本关要求先出最大／最小牌。"],
        sector: ["Clock segment", "从指针起点(🧭 / START) 开始，按顺时针序号(↻) 比较六个时段。每段至少一张，总和(Σ)可以相等；差值(Δ)关比较两张牌的大数减小数。颜色、数量、目标等条件在揭牌时判定。通过(✓)、未通过(✕)只在结算后显示。"],
        ready: ["Ready", "先讨论(💬)并商量目标。Ready 会让你看见自己的手牌并保持静默(🤫)，不能撤销；全员准备后才允许出牌。第一个人 Ready 后公共目标(🎯)锁定。"],
        down: ["Place face down", "暗置(🔒)：将选中的手牌放到选中的时段，立即结束你的回合。队友能看到牌背颜色、是谁出的和出牌顺序(#)，不能看到数值。已放的牌不能移动。"],
        up: ["Place face up", "明置(👁)：花一个全队共享的明牌额度，将选中的牌公开放置。基础额度等于人数，重试最多获得额外 3 次。禁止明牌(🙈)的静夜练习即使有奖励也不能明置。"],
        plan: ["Shared target", "公共目标(🎯)：讨论时用增加(+)／减少(−)约定各段的大致目标。目标只是参考，不参与胜负。首位玩家 Ready 后锁定。自由指针关卡的目标按起点顺序显示。"],
        hand: ["Clock hand", "指针起点(🧭 / START) 决定顺时针序号(↻)。普通钟盘从时段 1 开始。自由指针练习可在看牌前选择起点；结算会尝试所有起点，保留原位置或找到可通过的位置。这里只改变比较起点，不旋转牌或规则。"],
        next: ["Next Round", "确认你已经看完揭牌结果。所有玩家都确认后，才执行显示的重试、下一关、跳过或结束。机器人只确认自己；有人掉线时会继续等待。"],
        choice: ["Continue choice", "重试(🔁 Retry)保留失败奖励；跳过(✉️ Skip to Regrets)将本关记入遗憾封套并重置奖励，主路线结束后会重新挑战。下一关(→ Next Clock)前往下一个钟盘；End Journey 结束路线。修改继续方式会清空已有确认。"],
        reserve: ["Two-player reserve", "备用牌(✉️ Reserve)：两人局各有两张未查看的牌。双方各出完两张（全队第 4 张落下）后，同时加入手牌。未知数值(?)连本人也不能提前看到。"],
        quota: ["Face-up allowance", "明牌额度(👁)：已使用次数／全队总额度。太阳(☀️)和月亮(🌙)牌共用额度。通常总额度等于人数，重试奖励最多 +3；禁止明牌(🙈)的关卡始终为 0。"],
        regrets: ["Regrets", "遗憾封套(✉️ Regrets)记录跳过的钟盘数量；主路线完成后会依次重访。它与两人局的备用牌(✉️ Reserve)用途不同。"],
        players: ["Players", "讨论中(💬 Planning)、已准备并保持静默(🤫 Ready)、当前出牌者(▶ Playing)、已确认继续(✓ Ready)。机器人(🤖)也只确认自己的回合。牌背太阳(☀️)／月亮(🌙)颜色公开，备用牌(✉️)显示剩余数量。"],
        metric: ["Clock values", "总和(Σ)是时段中所有牌的数值相加；差值(Δ)是两张牌的大数减小数。从起点(🧭)顺时针(↻)比较，后一段必须大于等于(≥)前一段，允许相等。上限(≤)始终约束总和；无上限(∞)表示本关不限制总和。"],
        checks: ["Revealed checks", "通过(✓)与未通过(✕)表示揭牌后的条件判定。未通过的条件直接列出；展开 Passed checks 可以查看已通过的条件。所有人确认 Next Round 后才继续。"],
        rules: ["Clock rules", "禁止明牌(🙈)：只能暗置。先出最大(⬆️)／最小(⬇️)：每次从自己的当前手牌中选最大／最小值。自由指针(🧭)：可改变比较起点。具体数量、颜色、区间和落点要求见各时段。"],
    };

    const hints = {
        card: "太阳 Solar(☀️)／月亮 Lunar(🌙)各有 1–12。未知(?)在 Ready 后可见；选一张牌和一个时段，再确认放置。",
        players: "讨论(💬) → 静默(🤫) → 出牌(▶)。确认继续(✓)，机器人(🤖)。牌背太阳(☀️)／月亮(🌙)公开，备用牌(✉️)暂不看。",
        metric: "总和(Σ)：牌值相加；差值(Δ)：大数减小数。顺时针(↻)非递减，可相等。上限(≤)约束总和；∞ 表示无上限。",
        quota: "明牌(👁)：已用／总额度，全队共享。重试最多 +3；禁止明牌(🙈)时为 0。",
        reserve: "备用牌(✉️ Reserve)：两人局各 2 张；全队放完第 4 张后加入手牌，此前数值(?)保密。",
        regrets: "遗憾封套(✉️ Regrets)：跳过的钟盘数；完成主路线后会重新挑战。",
        plan: "公共目标(🎯)仅供参考，不参与胜负。+／− 调整数值；首位玩家 Ready 后锁定。",
        hand: "起点(🧭 / START)决定顺时针(↻)比较顺序。看牌前可调整；结算也会尝试其他起点。",
        rules: "禁明牌(🙈)；先出手中最大(⬆️)／最小(⬇️)；自由指针(🧭)可改变起点。",
    };

    const TAKE_TIME_HELP_CONFIG = {
        gameId: "take_time",
        title: "Take Time",
        compact: true,
        basic: {
            win: {
                zh: "全队合作让每只钟盘的六个时段按本关顺序排好并满足全部条件，完成路线上的所有钟盘就算赢。",
                en: "Work together to fill every clock's six segments in the required order and satisfy all its conditions, clearing every clock on the route to win."
            },
            turn: {
                zh: "看牌前先讨论，按 Ready 看自己的牌后保持静默，轮到自己时选一张手牌和一个时段，再暗置(🔒)或明置(👁)。",
                en: "Discuss before looking, press Ready to see your hand and stay silent, then on your turn choose a card and a segment and place it face down (🔒) or face up (👁)."
            },
            key: {
                zh: "先约定各段大致要多大，再用牌背颜色和有限的明牌额度(👁)配合队友，给后面还没出的牌留位置。",
                en: "Agree on rough targets before looking, then use public card colours and the limited face-up allowance (👁) to leave room for your teammates' remaining cards."
            }
        },
        sections: [
            {
                id: "flow",
                label: { zh: "一关怎么玩", en: "Playing a clock" },
                html: {
                    zh: "<ol><li><strong>讨论(💬)。</strong>此时看不到手牌数字，先商量哪些时段留给小牌、大牌和特殊牌。公共目标(🎯)只是参考，不影响判定，第一位玩家 Ready 后就锁定。</li>"
                        + "<li><strong>看牌后静默(🤫)。</strong>按 Ready 只能让自己看到自己的牌，之后不能再交流牌值或计划，也不能撤销。等全员准备后，任何人都可以出第一张，然后按座位顺序轮流。</li>"
                        + "<li><strong>出一张牌。</strong>选下方手牌，再选钟盘时段，最后选暗置(🔒)或明置(👁)。暗牌只有本人知道数字，队友能看到颜色、出牌人和出牌顺序(#)。明牌所有人都能读，出完立即结束回合，牌不能收回或移动。</li>"
                        + "<li><strong>揭牌回顾。</strong>手牌和备用牌全部用完后揭牌。通常共 12 张，有补牌的关卡可能更多，回顾后要等所有人确认才继续。</li></ol>"
                        + "<h3>发牌与备用牌</h3><p>太阳(☀️)和月亮(🌙)各有 1–12，共 24 张，每关随机发出其中 12 张，牌背颜色始终公开。</p>"
                        + "<table><thead><tr><th>人数</th><th>每人的牌</th></tr></thead><tbody><tr><td>2 人</td><td>4 张手牌，另有 2 张备用牌(✉️)</td></tr><tr><td>3 人</td><td>4 张手牌</td></tr><tr><td>4 人</td><td>3 张手牌</td></tr></tbody></table>"
                        + "<p>两人局在全队放完第 4 张后，双方同时把备用牌(✉️)加入手牌，此前连本人也看不到备用牌数字。</p>"
                        + "<h3>明牌额度</h3><p>明置(👁)每次用掉一份全队额度，基础总额等于人数。失败后重试每次多一份，最多额外 3 份，禁止明牌(🙈)的关卡始终为 0。</p>",
                    en: "<ol><li><strong>Discuss (💬).</strong> Card values are still hidden. Agree which segments need small cards, large cards or specific colours. Shared targets (🎯) are only a reference, not scoring conditions, and lock when the first player presses Ready.</li>"
                        + "<li><strong>Look, then stay silent (🤫).</strong> Ready reveals only your own hand to you. You may no longer discuss values or plans and cannot undo Ready. Once everyone is ready, anyone may play first, then turns follow seat order.</li>"
                        + "<li><strong>Place one card.</strong> Select a card in your hand below the clock, choose a segment, then place it face down (🔒) or face up (👁). Only its owner knows a face-down value. Everyone sees its colour, owner and placement order (#). Face-up values are public. Placing ends your turn and cards cannot be taken back or moved.</li>"
                        + "<li><strong>Reveal and review.</strong> Reveal when all hands and reserves are empty. Usually twelve cards are played, but draw clocks can add more. Everyone must confirm after reviewing before play continues.</li></ol>"
                        + "<h3>Dealing and reserves</h3><p>Solar (☀️) and lunar (🌙) each run from 1–12, making 24 cards. Twelve are dealt at random each clock, and card-back colours are always public.</p>"
                        + "<table><thead><tr><th>Players</th><th>Cards per player</th></tr></thead><tbody><tr><td>2</td><td>4 in hand and 2 reserve cards (✉️)</td></tr><tr><td>3</td><td>4 in hand</td></tr><tr><td>4</td><td>3 in hand</td></tr></tbody></table>"
                        + "<p>After the team's fourth placement in a two-player game, both players add their reserves (✉️) to their hands. Nobody, including the owner, can see reserve values before then.</p>"
                        + "<h3>Face-up allowance</h3><p>Each face-up placement (👁) uses one shared allowance. The base allowance equals the player count. Each failure adds one for a retry, up to three extra. No-face-up clocks (🙈) always allow zero.</p>"
                }
            },
            {
                id: "reveal",
                label: { zh: "钟盘怎么过", en: "Passing the clock" },
                html: {
                    zh: "<p>六段都通过才算成功，任何一项失败都会让整关失败。先看下面三条，再看当前关卡的额外条件。</p>"
                        + "<ol><li><strong>不能空段。</strong>六个时段每段至少一张。</li><li><strong>按起点排大小。</strong>从指针(🧭 / START)开始，按顺时针(↻)比较六段总和(Σ)，后一段不能比前一段小，可以相等，末段不再与起点比较。</li><li><strong>不超过上限。</strong>通常每段总和不超过 24，无上限(∞)的关卡例外。</li></ol>"
                        + "<p>例如起点后的总和依次为 3、7、7、12、18、24，就符合大小顺序，但仍要满足各段自己的要求。</p>"
                        + "<table><thead><tr><th>钟盘条件</th><th>实际意思</th></tr></thead><tbody><tr><td>数量与颜色</td><td>写恰好几张就不能多也不能少，指定太阳(☀️)和月亮(🌙)也限定整组组合。</td></tr><tr><td>总和区间</td><td>总和(Σ)要落在区间内，包括两端。</td></tr><tr><td>最接近某个数</td><td>与全盘其他五段比较距离，可以并列，不要求恰好等于目标。</td></tr><tr><td>最大或最小牌</td><td>比较本关实际打出的所有牌，而不只是你自己的手牌。</td></tr></tbody></table>"
                        + "<p>差值(Δ)关每段恰好两张，按大数减小数排序，其他区间、上限和目标仍按总和(Σ)判断。揭牌后未通过(✕)的原因直接列在时段里，通过(✓)的条件可以展开查看。</p>",
                    en: "<p>All six segments must pass. One failed condition fails the whole clock. Start with these three rules, then apply the extra conditions for the current level.</p>"
                        + "<ol><li><strong>No empty segments.</strong> Every segment needs at least one card.</li><li><strong>Order from the hand.</strong> Starting at the hand (🧭 / START), compare sums (Σ) clockwise (↻). Each must be at least the previous sum. Ties are allowed, and the last is not compared back to the start.</li><li><strong>Stay under the cap.</strong> A segment's sum normally cannot exceed 24. No-cap clocks (∞) are exceptions.</li></ol>"
                        + "<p>For example, sums of 3, 7, 7, 12, 18, 24 satisfy the order. Every segment must still meet its own conditions.</p>"
                        + "<table><thead><tr><th>Clock condition</th><th>What it means</th></tr></thead><tbody><tr><td>Count and colours</td><td>An exact count allows no extra or missing cards. Specified solar (☀️) and lunar (🌙) cards define the entire combination.</td></tr><tr><td>Sum range</td><td>The sum (Σ) must lie within the range, including its endpoints.</td></tr><tr><td>Closest to a number</td><td>Compare the distance against all five other segment sums. Ties count, and an exact match is not required.</td></tr><tr><td>Highest or lowest card</td><td>Compare all cards actually played on this clock, not just your own hand.</td></tr></tbody></table>"
                        + "<p>Difference clocks (Δ) require two cards per segment and order the larger number minus the smaller. Ranges, caps and targets still use sums (Σ). After the reveal, failed conditions (✕) appear directly in each segment and passed conditions (✓) can be expanded.</p>"
                }
            },
            {
                id: "current_level",
                label: { zh: "当前关卡", en: "Current level" },
                get html() {
                    return { zh: currentLevelHelp("zh"), en: currentLevelHelp("en") };
                }
            },
            {
                id: "advanced",
                label: { zh: "进阶章节", en: "Later chapters" },
                html: {
                    zh: "<ul><li><strong>出牌顺序。</strong>先出最大(⬆️)或最小(⬇️)只看自己当前手牌，最左牌(⬅️)按固定发牌顺序。指定第几张落点按全队出牌次序计算，最后一张指真正的最后一次出牌。</li>"
                        + "<li><strong>自由指针(🧭)。</strong>第一位玩家 Ready 前可以改起点，揭牌时会尝试其他可行起点。只改变比较顺序，不移动牌和特殊规则。</li>"
                        + "<li><strong>补牌(📥)。</strong>只在标记时段出牌后补一张，直到未发牌堆用尽。空手玩家跳过，全体手牌与备用牌用尽才揭牌，所以总数可能超过 12。</li>"
                        + "<li><strong>旋转(↻ / ↺)。</strong>标记时段出牌后，所有印刷规则一起转一格，牌留在原位。禁放规则(⛔)可以转到已有牌的时段，但不能直接往它所在时段出牌，8.4 的印刷指针也随规则转动。</li>"
                        + "<li><strong>相邻与首牌。</strong>只在标记边界检查总和相等或最小差距。首牌指针另外比较各段第一张牌的大小，与总和起点分开。10.4 的秒针(⏱)禁止向两端放牌，每次出牌后顺时针前进一段。</li></ul>",
                    en: "<ul><li><strong>Play order.</strong> Highest (⬆️) or lowest first (⬇️) compares only your current hand. Leftmost first (⬅️) follows the fixed dealt order. Numbered placements count the whole team's cards, and the final card means the actual last placement.</li>"
                        + "<li><strong>Movable hand (🧭).</strong> Choose the start before anyone presses Ready. The reveal tries other valid starts if needed. This changes only the comparison order, not the cards or printed rules.</li>"
                        + "<li><strong>Intrusion draws (📥).</strong> Playing on a marked segment refills one card until the undealt deck is empty. Empty hands are skipped. Reveal only when all hands and reserves are empty, so play may exceed twelve cards.</li>"
                        + "<li><strong>Rotation (↻ / ↺).</strong> After placing on a marked segment, all printed rules turn one segment together while cards stay put. Rotate a blocked rule (⛔) onto cards already placed, but never play directly on its segment. The printed hand on 8.4 rotates too.</li>"
                        + "<li><strong>Boundaries and first cards.</strong> Check equal sums or minimum gaps only at marked boundaries. A separate first-card hand orders the first card in each segment independently of the sum hand. The second hand (⏱) on 10.4 blocks its endpoints and advances clockwise after every placement.</li></ul>"
                }
            },
            {
                id: "retry",
                label: { zh: "继续与路线", en: "Continue and route" },
                html: {
                    zh: "<p>先看揭牌结果，再决定怎么继续，最后每人按一次 Next Round。所有人确认前不会重新发牌，未连线的玩家也要等待，机器人只确认自己的席位。</p>"
                        + "<ul><li><strong>通过后继续。</strong>默认进入下一个钟盘，全部路线和遗憾关卡通过才算完成旅程。</li><li><strong>失败后重试(🔁)。</strong>重新发牌挑战本关，保留额外明牌奖励，累计最多 3 份。</li><li><strong>跳过到遗憾封套(✉️)。</strong>暂时离开本关并清空奖励，主路线结束后还会依次重访。</li><li><strong>结束旅程。</strong>End Journey 只在轮末可选，所有人确认后结束，未完成数量仍会列出。</li></ul>"
                        + "<p>只有尚未确认的人能改继续方式，修改会清空全队已有确认。轮末选新钟盘也只是提案，仍须全员确认。</p>"
                        + "<h3>选关与进度</h3><p>官方路线有 10 章共 40 关，另有 11 个独立原创练习。开局先选关，第一位玩家 Ready 前可以切关，切关会清空当前路线进度、遗憾和奖励。Rebirth 组合模式不在这里。</p>",
                    en: "<p>Review the reveal, agree how to continue, then each press Next Round. No new cards are dealt until everyone confirms, including disconnected players. Bots confirm only their own seat.</p>"
                        + "<ul><li><strong>Continue after passing.</strong> Advance to the next clock by default. The journey is complete only after the route and every regret clock are cleared.</li><li><strong>Retry after failing (🔁).</strong> Redeal this clock and keep the extra face-up bonus, up to three extra allowances.</li><li><strong>Skip to Regrets (✉️).</strong> Set this clock aside and reset the bonus. Return to it after the main route.</li><li><strong>End the journey.</strong> End Journey is available only during review. It ends the route after everyone confirms and still reports unfinished clocks.</li></ul>"
                        + "<p>Only players who have not confirmed may change the continuation. A change clears the team's existing confirmations. Picking a new clock during review is also a proposal and needs everyone's confirmation.</p>"
                        + "<h3>Choosing a route</h3><p>There are forty official clocks in ten chapters and eleven separate original exercises. Choose a clock at the start and switch only before anyone presses Ready. Switching resets route progress, regrets and bonuses. Rebirth combinations are not included.</p>"
                }
            }
        ]
    };

    const TAKE_TIME_EXPLAIN = {
        clocks: { zh: "打开选关。官方 10 章共 40 关，原创练习单独列出。仅看牌前或轮末可切关，轮末仍需全员确认。切关清空本次路线进度。", en: "Browse forty official clocks in ten chapters, with original exercises listed separately. Switch before looking, or propose a change during review and wait for all confirmations. Switching clears route progress." },
        card: { zh: "你的手牌。太阳(☀️)和月亮(🌙)各有 1 到 12，未知数值(?)在按下 Ready 之前隐藏。点击选中一张自己的牌，再选一个时段。", en: "Your hand. Solar (☀️) and lunar (🌙) each run from 1 to 12, and unknown values (?) stay hidden until you press Ready. Click one of your cards to select it, then pick a segment." },
        sector: { zh: "钟盘上的六个时段。从指针起点(🧭 / START)开始按顺时针(↻)编号比较。每段至少一张，总和(Σ)允许相等。颜色、数量和目标条件在揭牌时判定。", en: "The six segments of the clock. They are compared clockwise (↻) starting from the clock hand (🧭 / START). Each needs at least one card and equal sums (Σ) are allowed. Colour, count and target conditions are judged at the reveal." },
        ready: { zh: "先讨论(💬)并商量目标。按下 Ready 才会看见自己的手牌，并且此后保持静默(🤫)，不能撤销。全员准备后才允许出牌，第一位玩家按下 Ready 后公共目标(🎯)锁定。", en: "Discuss (💬) and agree on a plan first. Ready reveals your own hand and starts the silence (🤫), and it cannot be undone. Cards may only be placed once everyone is ready, and the shared target (🎯) locks when the first player presses Ready." },
        down: { zh: "暗置(🔒)。把选中的手牌扣到选中的时段，并立即结束你的回合。队友能看到牌背颜色、出牌人和放置顺序(#)，看不到数值。已放的牌不能移动。", en: "Face down (🔒). Place the selected card on the selected segment and end your turn at once. Teammates see the card back colour, the player and the placement order (#), but never the value. Placed cards cannot be moved." },
        up: { zh: "明置(👁)。花掉一次全队共享的明牌额度(👁)，把选中的牌公开放置。额度通常等于人数，重试最多额外获得 3 次。禁止明牌(🙈)的关卡即使有额度也不能明置。", en: "Face up (👁). Spend one shared face-up allowance (👁) to place the selected card in the open. The allowance normally equals the player count and a retry grants at most three extra. A clock that forbids face-up cards (🙈) never allows it." },
        plan: { zh: "公共目标(🎯)。讨论时用加号(+)和减号(−)约定各段的大致目标。目标只是参考，不参与胜负，并在首位玩家按下 Ready 后锁定。", en: "Shared target (🎯). Use plus (+) and minus (−) during discussion to agree on a rough value per segment. It is a reference only, never part of the result, and it locks when the first player presses Ready." },
        hand: { zh: "指针起点(🧭 / START)决定顺时针(↻)的比较顺序。普通钟盘从时段 1 开始，自由指针关卡可以在看牌前选择起点，结算时也会尝试其他起点。", en: "The clock hand (🧭 / START) decides where the clockwise (↻) comparison begins. A normal clock starts at segment 1, while a movable hand clock lets you choose the start before looking at your cards and also tries other starts at scoring time." },
        next: { zh: "确认你已经看完揭牌结果。所有玩家都确认之后，才会执行显示的重试、跳过、下一关或结束。有人改选继续方式时，已有确认会被清空。", en: "Confirm that you have read the reveal. The displayed retry, skip, next clock or end only happens once every player has confirmed. Changing the continuation clears the confirmations already given." },
        choice: { zh: "选择继续方式。重试(🔁)保留失败得到的奖励额度。跳过(✉️)把本关记入遗憾封套(✉️)并重置奖励，主路线结束后会重新挑战。下一关(→)前往下一个钟盘。End Journey 结束本次路线。", en: "Choose how to continue. Retry (🔁) keeps the bonus earned by failing. Skip (✉️) files this clock into the regrets envelope (✉️) and resets the bonus, and you meet the clock again after the main route. Next clock (→) moves on. End Journey closes the route." },
        reserve: { zh: "备用牌(✉️)。两人局每人两张未查看的牌，全队放下第 4 张牌之后同时加入手牌。未知数值(?)连本人也不能提前看到。", en: "Reserve cards (✉️). In a two player game each player holds two unseen cards that join the hand together once the fourth card of the team lands. Their unknown values (?) stay hidden even from the owner." },
        quota: { zh: "明牌额度(👁)。已使用次数与全队总额度，太阳(☀️)和月亮(🌙)共用。总额度通常等于人数，重试奖励最多 +3，禁止明牌(🙈)的关卡为 0。", en: "Face-up allowance (👁), shown as used out of the team total and shared by solar (☀️) and lunar (🌙) cards. The total normally equals the player count, a retry adds at most three, and a no face-up clock (🙈) is always zero." },
        regrets: { zh: "遗憾封套(✉️)记录被跳过的钟盘数量，主路线完成之后会依次重访。它与两人局的备用牌(✉️)用途不同。", en: "The regrets envelope (✉️) counts the clocks you skipped, and they are revisited one by one after the main route. It has nothing to do with the two player reserve cards (✉️)." },
        players: { zh: "所有玩家的状态。讨论中(💬)、已准备并保持静默(🤫)、当前出牌者(▶)、已确认继续(✓)。牌背的太阳(☀️)和月亮(🌙)颜色公开，备用牌(✉️)显示剩余数量。", en: "The state of every player: discussing (💬), ready and silent (🤫), currently playing (▶) or confirmed to continue (✓). Card back colours solar (☀️) and lunar (🌙) are public, and reserve cards (✉️) show how many are left." },
        metric: { zh: "钟盘数值。总和(Σ)是时段内所有牌相加，差值(Δ)是两张牌的大数减小数。从起点(🧭)顺时针(↻)比较，后一段必须大于等于(≥)前一段，允许相等。上限(≤)约束总和，无上限(∞)表示本关不限制总和。", en: "Clock values. The sum (Σ) adds every card in a segment and the difference (Δ) is the larger number minus the smaller one. Compared clockwise (↻) from the start (🧭), each segment must be greater than or equal to (≥) the previous one, and equal values are fine. The cap (≤) limits the sum and no cap (∞) means this clock does not limit it." },
        checks: { zh: "揭牌后的条件判定。通过(✓)与未通过(✕)标出每个条件，未通过的直接列出，展开 Passed checks 可以查看已经通过的条件。", en: "The conditions judged after the reveal. Passed (✓) and failed (✕) mark every condition. Failed ones are listed directly and expanding Passed checks shows the ones that succeeded." },
        rules: { zh: "本关的特殊规则。禁止明牌(🙈)表示只能暗置。先出最大(⬆️)和先出最小(⬇️)表示每次从自己的手牌里选最大或最小的值。自由指针(🧭)可以改变比较起点。", en: "The special rules of this clock. No face-up (🙈) means face down only. Highest first (⬆️) and lowest first (⬇️) mean you always play the largest or smallest value in your hand. A movable hand (🧭) can change the starting segment." },
        dialog_close: { zh: "关闭当前对话框。对话框也可以按 Esc 或者点击外部区域关闭。", en: "Close the current dialog. You can also press Esc or click outside the dialog to dismiss it." },
    };

    const TAKE_TIME_ADVANCED_RULES = {
        zh: "最左牌(⬅️)按发牌顺序出牌。补牌(📥)时段出牌后从剩余牌堆补一张，全体手牌用完才结算。旋转(↻/↺)只移动钟盘规则，已放的牌留在原地，禁放(⛔)时段靠旋转取得牌。相邻条件只约束标记边界。首牌起点比较各段第一张牌，秒针(⏱)禁止向两端放牌，每次出牌后顺时针前进一段。",
        en: "Leftmost (⬅️) follows the dealt hand order. Draw segments (📥) refill from the undealt deck until all hands are empty. Rotation (↻/↺) moves only the clock rules, leaving placed cards fixed. Blocked segments (⛔) receive cards through rotation. Boundary conditions apply only where marked. The first-card hand orders each segment's first card. The second hand (⏱) blocks its endpoints and advances clockwise after every placement."
    };
    TAKE_TIME_EXPLAIN.rules = {
        zh: `${TAKE_TIME_EXPLAIN.rules.zh} ${TAKE_TIME_ADVANCED_RULES.zh}`,
        en: `${TAKE_TIME_EXPLAIN.rules.en} ${TAKE_TIME_ADVANCED_RULES.en}`
    };
    hints.rules = TAKE_TIME_ADVANCED_RULES.zh;
    for (let index = 0; index < 6; index += 1) {
        Object.defineProperty(TAKE_TIME_EXPLAIN, `sector_${index}`, {
            get: () => ({
                zh: `${TAKE_TIME_EXPLAIN.sector.zh} ${view ? segmentDescription(index) : ""} ${TAKE_TIME_ADVANCED_RULES.zh}`,
                en: `${TAKE_TIME_EXPLAIN.sector.en} Segment ${index + 1}: ${view?.clock.segments[index].labels.join(" / ") || "At least one card"}. ${TAKE_TIME_ADVANCED_RULES.en}`
            })
        });
    }

    let takeTimeHelpWidget = null;
    let takeTimeExplainWidget = null;
    let takeTimeHintWidget = null;

    function initTakeTimeHelpExplain() {
        if (takeTimeHelpWidget || typeof window.obgCreateHelp !== "function") return;
        takeTimeHelpWidget = window.obgCreateHelp(TAKE_TIME_HELP_CONFIG);
        takeTimeExplainWidget = window.obgCreateExplain({
            gameId: "take_time",
            attribute: "data-tt-explain",
            explanations: TAKE_TIME_EXPLAIN,
            button: explainButton,
            root: () => document.querySelector('.game-panel[data-game-theme="take_time"]'),
            bypass: ["#takeTimeHintBtn", "#takeTimeHelpBtn", "#takeTimeExplainBtn", ".obg-help-dialog"],
            onChange: active => {
                if (!active) return;
                hideTip();
                takeTimeHintWidget?.close();
                takeTimeHelpWidget.close();
            }
        });
        takeTimeHintWidget = window.obgCreateHint({
            gameId: "take_time",
            button: hintButton,
            className: "take-time-advice-dialog",
            title: "Hint",
            onOpen: () => {
                hideTip();
                takeTimeExplainWidget?.exit();
                takeTimeHelpWidget.close();
            },
            render: renderHint
        });
        hintButton?.addEventListener("click", () => takeTimeHintWidget.open());
        helpButton?.addEventListener("click", () => {
            hideTip();
            takeTimeExplainWidget?.exit();
            takeTimeHintWidget.close();
            takeTimeHelpWidget.open();
        });
        explainButton?.addEventListener("click", () => takeTimeExplainWidget?.toggle());
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initTakeTimeHelpExplain);
    } else {
        initTakeTimeHelpExplain();
    }

    const explaining = () => Boolean(takeTimeExplainWidget?.isActive());

    function esc(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[character]));
    }

    function renderHint(language) {
        if (pending) return `<p>${language === "en" ? "Wait for your last move to be confirmed." : "等服务器确认刚才的操作，不要重复提交。"}</p>`;
        const model = window.takeTimeHints.build(view, { card: selectedCard, segment: selectedSegment }, language);
        return `<p class="take-time-advice-summary">${esc(model.summary)}</p>`
            + `<ol class="take-time-advice-list">${model.items.map(item => `<li><h3>${esc(item.title)}</h3>${item.reasons.map(reason => `<p>${esc(reason)}</p>`).join("")}</li>`).join("")}</ol>`
            + model.notes.map(note => `<p class="take-time-advice-note">${esc(note)}</p>`).join("");
    }

    function currentLevelHelp(language) {
        const text = (zh, en) => language === "en" ? en : zh;
        if (!view?.clock || view.phase === "setup") {
            return `<p>${text("请先在选关界面选择钟盘，这里会显示所选关卡的特殊规则。", "Choose a clock in Levels first. Its special rules will appear here.")}</p>`;
        }
        const clock = view.clock;
        const rules = [];
        const addRule = (zh, en) => rules.push(text(zh, en));
        const start = (view.result?.hand_segment ?? view.hand_segment ?? 0) + 1;
        addRule(`每个时段至少放一张牌。当前从时段 ${start} 的指针起点(🧭 / START)开始，按顺时针(↻)比较六段，允许相等，不比较最后一段与起点。`,
            `Every segment needs at least one card. Starting at the clock hand (🧭 / START), currently segment ${start}, compare all six clockwise (↻). Ties are allowed, and the last segment is not compared back to the start.`);
        if (clock.metric === "difference") {
            addRule("本关每段恰好两张牌，按差值(Δ)，即大数减小数，依次非递减排列。上限、区间、最近目标和相邻边界仍比较总和(Σ)。",
                "Every segment must hold exactly two cards. Order their differences (Δ), larger minus smaller, from lowest to highest. Caps, ranges, closest targets and boundaries still use sums (Σ).");
        } else {
            addRule("六段按总和(Σ)依次非递减排列，也就是后一段总和不能小于前一段。",
                "Order the six sums (Σ) from lowest to highest. Each sum must be at least the previous one.");
        }
        addRule(clock.cap == null ? "本关无总和上限(∞)，不受通常的 24 点上限限制。" : `每段的总和(Σ)不得超过 ${clock.cap}。`,
            clock.cap == null ? "This clock has no sum cap (∞). The usual limit of 24 does not apply." : `Each segment's sum (Σ) must not exceed ${clock.cap}.`);
        if (clock.movable_hand) {
            addRule("自由指针(🧭)可以在首位玩家 Ready 前选择起点。揭牌时若原起点不能满足排列次序，会自动寻找可行起点，不会移动牌或改变各段的特殊条件。",
                "Choose the movable hand (🧭) before anyone presses Ready. At the reveal, if that start cannot satisfy the ordering, another valid start is used if possible. Cards and segment conditions do not move.");
        }
        if (clock.no_face_up) {
            addRule("禁止明牌(🙈)：本关只能暗置(🔒)，重试奖励也不能增加明置机会。",
                "No face-up cards (🙈): only face-down placement (🔒) is allowed, even with retry bonuses.");
        }
        if (clock.play_order === "highest") {
            addRule("先出最大(⬆️)：每次必须打出自己当前手牌中数值最大的一张，同值时可任选。它不要求你打出全队最大的牌。",
                "Highest first (⬆️): play a highest-valued card from your own current hand on every turn. Choose either on a tie. This does not mean the highest card in the team.");
        } else if (clock.play_order === "lowest") {
            addRule("先出最小(⬇️)：每次必须打出自己当前手牌中数值最小的一张，同值时可任选。它不要求你打出全队最小的牌。",
                "Lowest first (⬇️): play a lowest-valued card from your own current hand on every turn. Choose either on a tie. This does not mean the lowest card in the team.");
        } else if (clock.play_order === "leftmost") {
            addRule("先出最左牌(⬅️)：必须按发牌后固定的手牌顺序，从最左边开始出牌，不能按数值重新挑选。",
                "Leftmost first (⬅️): play the leftmost card in your fixed dealt hand order. You cannot choose a different card by value.");
        }
        for (const [placement, segment] of Object.entries(clock.required_plays || {})) {
            addRule(placement === "last" ? `全队真正的最后一张牌必须放在时段 ${segment + 1}，有补牌时不一定是第 12 张。` : `全队第 ${placement} 张牌必须放在时段 ${segment + 1}，按全队出牌次序而非个人回合计算。`,
                placement === "last" ? `The team's actual final card must go to segment ${segment + 1}. With draws, this need not be card 12.` : `Placement ${placement} must go to segment ${segment + 1}. Count the whole team's placements, not an individual player's turns.`);
        }
        if (clock.segments.some(rule => rule.draw)) {
            addRule("补牌(📥)只在下列标记时段触发。若未发牌堆尚有牌，出牌者立即补一张。牌堆用尽不再补牌，全体手牌和备用牌用完才揭牌，空手玩家自动跳过。",
                "Draw (📥) triggers only in the marked segments below. If the undealt deck is not empty, the player immediately draws one replacement. Once it is empty, no more cards are drawn. Reveal only after all hands and reserves are empty, skipping empty hands.");
        }
        if (clock.segments.some(rule => rule.rotate)) {
            addRule(`旋转(↻/↺)只移动钟盘上的规则，已放下的牌保持原位。${clock.movable_hand ? "自由指针留在原位。" : "本关印刷指针随钟盘一起旋转。"}下面按当前旋转后的实际时段位置列出规则。`,
                `Rotation (↻/↺) moves the printed rules, not the placed cards. ${clock.movable_hand ? "The movable hand stays in place." : "This clock's printed hand rotates with the clock."} The segment rules below reflect the current rotated positions.`);
        }
        if (clock.spread != null) {
            addRule(`全盘六段总和(Σ)的最大值减最小值不得超过 ${clock.spread}，不是只检查相邻两段。`,
                `The largest of all six sums (Σ) minus the smallest must not exceed ${clock.spread}. This is not just an adjacent-pair check.`);
        }
        if (clock.first_hand != null) {
            addRule(`除总和次序外，还要从首牌指针的时段 ${clock.first_hand + 1} 开始，顺时针比较每段最先放下那张牌的数值，依次非递减，允许相等。这个起点独立于总和指针。`,
                `In addition to sum order, start at the first-card hand in segment ${clock.first_hand + 1} and compare the first card placed in each segment clockwise, from lowest to highest. Ties are allowed. This start is independent of the sum hand.`);
        }
        if (view.second_hand != null) {
            addRule(`秒针(⏱)当前禁止向时段 ${view.second_hand + 1} 和 ${(view.second_hand + 3) % 6 + 1} 放牌。每次出牌后秒针顺时针前进一段，两个禁放落点也随之移动。`,
                `The second hand (⏱) currently blocks segments ${view.second_hand + 1} and ${(view.second_hand + 3) % 6 + 1}. After every placement it advances one segment clockwise, moving both blocked endpoints.`);
        }
        const lowSegments = clock.segments.flatMap((rule, index) => rule.extreme === "lowest" ? [index + 1] : []);
        if (lowSegments.length > 1) {
            addRule(`全场最小牌标记在时段 ${lowSegments.join("、")}。将全场最小的 ${lowSegments.length} 张牌分开放到这些时段，每段一张，不能把它们都堆在同一段，数值相等允许并列。`,
                `Lowest-card markers are in segments ${lowSegments.join(", ")}. Split the ${lowSegments.length} lowest cards on the entire clock between these segments, one in each, rather than putting them together. Ties in value are allowed.`);
        }
        const segments = clock.segments.map((rule, index) => {
            const details = [];
            const add = (zh, en) => details.push(text(zh, en));
            if (rule.colors) {
                const colors = rule.colors.map(color => color === "solar" ? text("一张太阳(☀️)", "one solar (☀️)") : text("一张月亮(🌙)", "one lunar (🌙)"));
                add(`恰好放 ${colors.join(" + ")}，这是完整的牌色与张数组合，不能再加其他牌。`,
                    `Hold exactly ${colors.join(" + ")}. This specifies the entire colour and card-count combination, with no extra cards.`);
            }
            if (rule.count != null) add(`恰好 ${rule.count} 张牌。`, `Hold exactly ${rule.count} ${rule.count === 1 ? "card" : "cards"}.`);
            if (rule.range) add(`总和(Σ)在 ${rule.range[0]}–${rule.range[1]} 之间，包含两端。`, `The sum (Σ) must be from ${rule.range[0]} to ${rule.range[1]}, inclusive.`);
            if (rule.closest != null) add(`总和(Σ)必须是全盘六段中最接近 ${rule.closest} 的，可以并列，不要求恰好等于目标。`, `The sum (Σ) must be closest to ${rule.closest} among all six segments. Ties are allowed and an exact match is not required.`);
            if (rule.extreme === "highest") add("至少含一张全盘数值最大的牌，同值允许并列。", "Contain a highest-valued card on the entire clock. Ties are allowed.");
            if (rule.extreme === "lowest") add(lowSegments.length > 1 ? "含一张分置的全盘最小牌，按上面的多段最小牌规则判定。" : "至少含一张全盘数值最小的牌，同值允许并列。", lowSegments.length > 1 ? "Contain one of the split lowest cards, following the multi-segment lowest-card rule above." : "Contain a lowest-valued card on the entire clock. Ties are allowed.");
            if (rule.forbidden) add(`禁止牌值 ${rule.forbidden.join("、")}，太阳(☀️)和月亮(🌙)都受限。这限制单张牌值而非总和，在揭牌时验证。`, `No card may have value ${rule.forbidden.join(", ")}, whether solar (☀️) or lunar (🌙). This restricts individual card values, not the sum, and is checked at the reveal.`);
            if (["solar_lowest", "both"].includes(rule.suit_extreme)) add("必须含有全盘最小的太阳牌(☀️)，同值允许并列，没有太阳牌不能通过。", "Contain a lowest solar card (☀️) on the entire clock. Ties are allowed, but having no solar card fails.");
            if (["lunar_highest", "both"].includes(rule.suit_extreme)) add("必须含有全盘最大的月亮牌(🌙)，同值允许并列，没有月亮牌不能通过。", "Contain a highest lunar card (🌙) on the entire clock. Ties are allowed, but having no lunar card fails.");
            if (rule.draw) add("在此出牌后触发补牌(📥)，仅在未发牌堆还有牌时补一张。", "After placing here, draw one replacement (📥) if the undealt deck still has a card.");
            if (rule.rotate) add(`在此出牌后，钟盘规则向${rule.rotate === 1 ? "顺时针(↻)" : "逆时针(↺)"}旋转一段。`, `After placing here, rotate the printed rules one segment ${rule.rotate === 1 ? "clockwise (↻)" : "counterclockwise (↺)"}.`);
            if (rule.blocked) add("禁止直接放牌(⛔)。通过旋转把这条规则移到已有牌的时段，牌本身留在原处。", "Direct placement is blocked (⛔). Rotate this rule onto cards already placed on the board.");
            if (rule.boundary) {
                const previous = (index + 5) % 6 + 1;
                add(rule.boundary.equal ? `与前一个时段 ${previous} 的总和(Σ)必须相等。` : `与前一个时段 ${previous} 的总和(Σ)绝对差至少为 ${rule.boundary.gap}。`,
                    rule.boundary.equal ? `The sum (Σ) must equal segment ${previous}'s sum.` : `The absolute difference from segment ${previous}'s sum (Σ) must be at least ${rule.boundary.gap}.`);
            }
            return details.length ? `<li><strong>${text("时段", "Segment")} ${index + 1}</strong>${text("：", ": ")}${esc(details.join(" "))}</li>` : "";
        }).join("");
        return `<h3>${esc(clock.name)}</h3><p>${text("按棋盘上的时段编号找位置，手机从左到右逐行排列，桌面环绕钟心排列。大小比较从指针(🧭 / START)开始，不一定从时段 1 开始。", "Find each segment by its number on the board. On phones they run left to right by row, while desktop segments surround the clock. Compare values from the hand (🧭 / START), which need not be segment 1.")}</p>`
            + `<h3>${text("本关整体规则", "Rules for this clock")}</h3><ul>${rules.map(rule => `<li>${esc(rule)}</li>`).join("")}</ul>`
            + `<h3>${text("各时段特殊规则", "Special rules by segment")}</h3>${segments ? `<ul>${segments}</ul><p>${text("未列出的时段没有额外条件，仍须遵守上面的整体规则。", "Unlisted segments have no additional conditions, but still follow the rules above.")}</p>` : `<p>${text("本关没有额外的时段条件，只需满足上面的整体规则。", "There are no additional segment conditions on this clock. Follow the rules above.")}</p>`}`;
    }

    function syncCurrentLevelHelp() {
        if (!takeTimeHelpWidget?.isOpen()) return;
        const root = takeTimeHelpWidget.element();
        const section = root?.querySelector('[data-obg-help-section="current_level"]');
        if (!section) return;
        const content = currentLevelHelp(window.obgHelpLang?.() || "zh");
        if (section.innerHTML !== content) {
            const body = root.querySelector(".obg-help-body");
            const scrollTop = body.scrollTop;
            section.innerHTML = content;
            body.scrollTop = scrollTop;
        }
    }

    function button(text, action, explanation, disabled = false, extra = "") {
        return `<button type="button" data-tt-action="${action}" data-tt-explain="${explanation}" ${disabled ? "disabled" : ""} ${extra}>${text}</button>`;
    }

    function info(text, description, explanation, extra = "") {
        if (description === explanations[explanation]?.[1]) description = hints[explanation] || description;
        return `<button type="button" class="take-time-info" data-tt-tip="${esc(description)}" data-tt-explain="${explanation}" ${extra}>${text}</button>`;
    }

    function segmentDescription(index) {
        const labels = view.clock.segments[index].labels;
        return `时段 ${index + 1}：${labels.length ? labels.join("；") : "至少一张牌"}。太阳(☀️)，月亮(🌙)。起点(🧭 / START)开始，按顺时针序号(↻)比较；允许相等。`;
    }

    function available(action) {
        return !pending && Boolean(view?.legal_actions.includes(action));
    }

    function playerName(id) {
        return view?.players.find(player => player.player_id === id)?.name || "Player";
    }

    function cardHTML(card, small = false) {
        const face = card.value == null ? "?" : card.value;
        const icon = card.color === "solar" ? "☀️" : "🌙";
        const marker = card.owner ? (card.face_up || view.result ? "👁" : card.value != null ? "🔒" : "") : "";
        const content = `<span>${icon}</span><strong>${face}</strong>${marker ? `<small>${marker}</small>` : ""}`;
        if (small) {
            const label = `${card.color === "solar" ? "太阳 Solar(☀️)" : "月亮 Lunar(🌙)"} · ${face === "?" ? "未知数值(?)" : face}${card.owner ? ` · ${playerName(card.owner)} · 放置顺序 #${card.order}` : " · 备用牌(✉️ Reserve)"}${marker === "🔒" ? " · 仅自己可见(🔒)" : marker === "👁" ? " · 公开可见(👁)" : " · 数值尚未公开"}`;
            return `<button type="button" class="take-time-mini ${card.color}" data-tt-tip="${esc(label)}" data-tt-explain="card" aria-label="${esc(label)}">${content}</button>`;
        }
        const disabled = !available("place") || !view.legal_card_ids.includes(card.id);
        return button(content, "card", "card", disabled,
            `class="take-time-card ${card.color} ${selectedCard === card.id ? "selected" : ""}" data-card="${esc(card.id)}" aria-pressed="${selectedCard === card.id}" aria-label="${esc(`${icon} ${face}`)}"`);
    }

    function boardHTML() {
        const start = view.result?.hand_segment ?? view.hand_segment;
        const sectors = view.board.map((cards, index) => {
            const result = view.result?.segments[index];
            const order = (index - start + 6) % 6 + 1;
            const labels = view.clock.segments[index].labels;
            const selected = selectedSegment === index;
            const disabled = !available("place") || !view.legal_segments.includes(index);
            const total = result ? info(`${view.clock.metric === "difference" ? `Δ ${result.value} · Σ ${result.sum}` : `Σ ${result.sum}`} ${result.passed ? "✓" : "✕"}`, `${explanations.metric[1]} ${result.passed ? "通过(✓)" : "未通过(✕)"}`, "metric", 'data-tt-total="true"')
                : "";
            const count = result ? "" : `<span class="take-time-count">${cards.length} ${cards.length === 1 ? "card" : "cards"}</span>`;
            const passed = result?.checks.filter(check => check.passed) || [];
            const failed = result?.checks.filter(check => !check.passed) || [];
            const checks = result ? `<div class="take-time-checks">${failed.map(check => `<span class="fail">✕ ${esc(check.label)}</span>`).join("")}${passed.length ? `<details><summary data-tt-explain="checks">✓ ${passed.length} passed checks</summary>${passed.map(check => `<span class="pass">✓ ${esc(check.label)}</span>`).join("")}</details>` : ""}</div>` : "";
            return `<div class="take-time-sector take-time-sector-${index} ${selected ? "selected" : ""} ${result ? result.passed ? "passed" : "failed" : ""}">
                <div class="take-time-sector-heading">${button(`<strong>${index === start ? "🧭" : ""} ${index + 1}</strong><span class="take-time-sector-meta"><small>${order === 1 ? "START" : `↻ ${order}`}</small>${count}</span>`, "sector", `sector_${index}`, disabled, `data-segment="${index}" aria-pressed="${selected}" aria-label="Select segment ${index + 1}, ${cards.length} cards"`)}</div>
                <span class="take-time-sector-rules">${info(labels.length ? labels.map(esc).join(" · ") : "至少一张", segmentDescription(index), `sector_${index}`)}</span>
                <span class="take-time-pile">${cards.map(card => cardHTML(card, true)).join("") || '<span class="take-time-empty">＋</span>'}</span>
                ${total}${checks}
            </div>`;
        }).join("");
        return `<div class="take-time-clock" aria-label="Six clock segments, clockwise from the hand">${sectors}
            <div class="take-time-clock-center"><div class="take-time-dial" aria-hidden="true"><span>🕰️</span></div><strong>${view.clock.metric === "difference" ? "DIFFERENCES" : "TAKE TIME"}</strong>
            <span>${view.clock.chapter === 7 ? `${view.placed_count} cards placed` : `${view.placed_count} / 12 cards`}</span>${info(`↻ ${view.clock.metric === "difference" ? "Δ 差值" : "Σ 总和"}递增 · 可相等`, explanations.metric[1], "metric")}
            ${info(view.clock.cap === null ? "∞ 无总和上限" : `Σ ≤ ${view.clock.cap}`, explanations.metric[1], "metric")}</div></div>`;
    }

    function playersHTML() {
        return view.players.map(player => {
            const own = player.player_id === view.you;
            const status = view.phase === "discussion" ? player.ready ? "🤫 Ready" : "💬 Planning"
                : view.result ? player.next_ready ? "✓ Ready" : "Reviewing"
                : player.player_id === view.current_turn ? "▶ Playing" : `${player.hand.length} in hand`;
            return `<div class="take-time-player ${player.player_id === view.current_turn ? "active" : ""}">
                <div><strong>${esc(player.name)}${own ? " · You" : ""}${player.is_bot ? " 🤖" : ""}</strong><small>${status}</small></div>
                ${info(`${player.hand.map(card => card.color === "solar" ? "☀️" : "🌙").join(" ") || "0 cards"}${player.reserve.length ? ` · ✉️ ${player.reserve.length}` : ""}`, explanations.players[1], "players", 'aria-label="Card backs and player status"')}</div>`;
        }).join("");
    }

    function planHTML() {
        const locked = !available("set_plan");
        return `<details class="take-time-details take-time-plan" data-detail="plan" ${planOpen ? "open" : ""}><summary data-tt-explain="plan">Shared plan ${locked ? "· Locked" : "· Optional"}</summary>
            <div class="take-time-plan-label">${info("🎯 Targets", explanations.plan[1], "plan")}<span>Optional reference</span></div><div class="take-time-plan-grid">${view.targets.map((target, index) => {
                const segment = (index + view.hand_segment) % 6;
                return `<div class="take-time-plan-cell"><span>Segment ${segment + 1}</span><div>${button("−", "plan", "plan", locked || target <= 0, `data-index="${index}" data-delta="-1" aria-label="Lower target ${segment + 1}"`)}<strong>${target}</strong>${button("+", "plan", "plan", locked || target >= 36, `data-index="${index}" data-delta="1" aria-label="Raise target ${segment + 1}"`)}</div></div>`;
            }).join("")}</div>${view.clock.movable_hand ? `<div class="take-time-hand-picker"><span>${info("Clock hand", explanations.hand[1], "hand")}</span>${[0, 1, 2, 3, 4, 5].map(index => button(String(index + 1), "hand", "hand", !available("set_hand"), `data-segment="${index}" aria-pressed="${view.hand_segment === index}"`)).join("")}</div>` : ""}</details>`;
    }

    function actionHTML() {
        const own = view.players.find(player => player.player_id === view.you);
        if (!own) return '<p class="take-time-notice">Spectating · Private card values are hidden.</p>';
        if (view.result) {
            const choices = {retry: "🔁 Retry", advance: "→ Next Clock", skip: "✉️ Skip to Regrets", finish: "End Journey", select_clock: `Level ${view.catalog.find(clock => clock.id === view.pending_clock)?.name || ""}`};
            if (view.game_over) {
                return `<div class="take-time-result-title">${view.journey_complete ? "🏆 Journey complete" : "Journey ended"}</div><p>${view.completed.length} / ${view.itinerary.length} clocks passed${view.journey_complete ? "." : ` · ${view.itinerary.length - view.completed.length} unfinished.`}</p>`;
            }
            const waiting = view.players.filter(player => !player.next_ready).map(player => player.name).join(", ");
            return `<div class="take-time-result-title">${view.result.success ? "✅ Test passed" : "🔎 Try again"}</div>
                <p>${view.result.success ? "已满足本关所有条件。" : `查看钟盘上的红色条件。重试奖励 +${view.bonus}${view.clock.no_face_up ? "；本关仍禁止明牌" : " 次明牌"}。`}</p>
                ${view.result.hand_segment !== view.result.planned_hand ? `<p>🧭 结算起点调整为时段 ${view.result.hand_segment + 1}。</p>` : ""}
                <div class="take-time-choice-row">${view.next_choices.map(choice => button(choices[choice], "choice", "choice", !available("choose_next"), `data-choice="${choice}" aria-pressed="${view.next_choice === choice}"`)).join("")}</div>
                <p class="take-time-next-summary">Continue: <strong>${choices[view.next_choice]}</strong></p>
                ${button(`Next Round · ${view.next_ready.length}/${view.players.length}`, "next", "next", !available("next_round"), 'class="take-time-primary take-time-next"')}
                <p class="take-time-waiting">${own.next_ready ? "Your confirmation is saved. " : "Review the revealed cards before continuing. "}${waiting ? `Waiting: ${esc(waiting)}` : ""}</p>`;
        }
        const handTitle = `<h3>${info("Your hand", explanations.card[1], "card")}</h3>`;
        const reserve = own.reserve.length ? `<div class="take-time-reserve">${info(`✉️ Reserve · ${own.reserve.length}`, explanations.reserve[1], "reserve")}${own.reserve.map(card => cardHTML(card, true)).join("")}</div>` : "";
        if (view.phase === "discussion") {
            return `${handTitle}<p class="take-time-hand-status">${own.ready ? "🤫 Keep silent · Waiting for everyone" : "💬 Discuss together before looking"}</p>
                <div class="take-time-hand">${own.hand.map(card => cardHTML(card)).join("")}</div>${reserve}
                ${button(own.ready ? "Ready · Waiting" : "Ready · Look at cards", "ready", "ready", !available("ready"), 'class="take-time-primary take-time-next"')}`;
        }
        const selected = own.hand.find(card => card.id === selectedCard);
        const canPlace = available("place") && selected && selectedSegment !== null;
        const quota = view.face_up_limit - view.face_up_used;
        const description = selected ? `${selected.color === "solar" ? "☀️" : "🌙"} ${selected.value}${selectedSegment !== null ? ` → Segment ${selectedSegment + 1}` : " · Choose a segment"}`
            : selectedSegment !== null ? `Segment ${selectedSegment + 1} · Choose a card` : "Choose a card, then a segment";
        return `${handTitle}<div class="take-time-hand">${own.hand.map(card => cardHTML(card)).join("")}</div>${reserve}
            <p class="take-time-selection" aria-live="polite">${description}</p><div class="take-time-place-actions">
            ${button("🔒 Place face down", "down", "down", !canPlace, 'class="take-time-primary"')}
            ${button(`👁 Place face up · ${quota}`, "up", "up", !canPlace || quota <= 0)}</div>
            <p class="take-time-hint">${pending ? "Sending…" : available("place") ? "Click empty space or press Esc to cancel." : "Waiting for your turn."}</p>`;
    }

    function render() {
        if (!view || !panel) return;
        hideTip();
        takeTimeHintWidget?.refresh();
        if (choosingClock && dialog.open) {
            const scrollTop = dialogBody.scrollTop;
            dialogBody.innerHTML = clockPickerHTML();
            dialogBody.scrollTop = scrollTop;
        }
        if (view.phase === "setup") {
            panel.innerHTML = `<div class="take-time-shell take-time-setup"><h2>Choose your clock</h2><p>40 official clocks · 10 chapters</p>${clockPickerHTML()}</div>`;
            return;
        }
        const own = view.players.some(player => player.player_id === view.you);
        let status;
        if (view.game_over) status = "Journey ended";
        else if (view.result) status = "⏸ Review the revealed clock";
        else if (view.phase === "discussion") status = "💬 Discuss before looking";
        else if (!view.current_turn) status = "🤫 Anyone may play first";
        else status = view.current_turn === view.you ? "▶ Your turn · Keep silent" : `🤫 ${playerName(view.current_turn)}'s turn`;
        const rules = [];
        if (view.clock.no_face_up) rules.push("🙈 禁止明牌");
        if (view.clock.play_order !== "any") rules.push({highest: "⬆️ 每次出手中最大牌", lowest: "⬇️ 每次出手中最小牌", leftmost: "⬅️ 按手牌顺序出最左牌"}[view.clock.play_order]);
        if (view.clock.movable_hand) rules.push("🧭 自由指针");
        if (view.clock.metric === "difference") rules.push("每段两张 · 按差值排序");
        if (view.clock.spread) rules.push(`全盘总和极差 ≤ ${view.clock.spread}`);
        if (view.clock.first_hand !== undefined) rules.push(`首牌起点 · ${view.clock.first_hand + 1}`);
        if (view.second_hand != null) rules.push(`⏱ 禁放 ${view.second_hand + 1} / ${(view.second_hand + 3) % 6 + 1}`);
        if (view.clock.chapter === 7) rules.push(`📥 Deck · ${view.deck_count}`);
        const origin = view.clock.source.startsWith("official_") ? `Official · Chapter ${view.clock.chapter || 1} / Clock ${view.clock.number || 1}` : "Original practice";
        panel.innerHTML = `<div class="take-time-shell"><div class="take-time-title-row"><div><span class="take-time-eyebrow">A MOMENT, TOGETHER</span><h2>${esc(view.clock.name)}</h2><span class="take-time-origin">${origin}</span></div><div class="take-time-progress"><strong>${view.completed.length}<small> / ${view.itinerary.length}</small></strong><span>clocks passed</span></div></div>
            <div class="take-time-status"><strong role="status">${info(esc(status), explanations.players[1], "players")}</strong><span>Attempt ${view.attempt} · ${info(`👁 ${view.face_up_used}/${view.face_up_limit}`, explanations.quota[1], "quota", 'aria-label="Face-up allowance used and total"')}</span></div>
            ${rules.length ? `<div class="take-time-clock-rules">${rules.map(rule => info(rule, explanations.rules[1], "rules")).join("")}</div>` : ""}
            <div class="take-time-layout ${view.result ? "is-review" : ""}"><section class="take-time-board-area">${boardHTML()}<div class="take-time-legend">${info("☀️ Solar", "太阳 Solar(☀️)：1–12 的浅色牌，牌背颜色公开。", "card")}${info("🌙 Lunar", "月亮 Lunar(🌙)：1–12 的深色牌，牌背颜色公开。", "card")}${info("🔒 Only you", "仅自己可见(🔒)：暗置的牌只有出牌者知道数字；结算时向全员公开。", "down")}${info("👁 Public", "公开可见(👁)：所有玩家都能看到数字。", "up")}</div></section>
            <section class="take-time-action-box">${actionHTML()}</section><div class="take-time-players">${playersHTML()}</div>${planHTML()}</div>
            <div class="take-time-footer">${info(`✉️ Regrets · ${view.regrets.length}`, explanations.regrets[1], "regrets")}<span>${own ? "🤝 Win or learn together" : "Spectator"}</span></div>
            <details class="take-time-details" data-detail="log" ${logOpen ? "open" : ""}><summary>Activity</summary><ol class="take-time-log">${view.log.slice().reverse().map(line => `<li>${esc(line)}</li>`).join("")}</ol></details>
            </div>`;
        panel.querySelectorAll("details[data-detail]").forEach(details => details.addEventListener("toggle", () => {
            if (details.dataset.detail === "plan") planOpen = details.open;
            else logOpen = details.open;
        }));
    }

    function clearSelection() {
        if (selectedCard === null && selectedSegment === null) return;
        selectedCard = null;
        selectedSegment = null;
        render();
    }

    function hideTip() {
        window.clearTimeout(tipTimer);
        window.clearTimeout(tipHideTimer);
        tipAnchor?.removeAttribute("aria-describedby");
        tipAnchor = null;
        tip.hidden = true;
    }

    function showTip(target, touch = false) {
        if (!target?.isConnected || explaining() || dialog.open || takeTimeHelpWidget?.isOpen() || takeTimeHintWidget?.isOpen()) return;
        hideTip();
        tipAnchor = target;
        tip.textContent = target.dataset.ttTip;
        tip.classList.toggle("is-touch", touch);
        tip.setAttribute("role", touch ? "status" : "tooltip");
        target.setAttribute("aria-describedby", tip.id);
        tip.hidden = false;
        const anchor = target.getBoundingClientRect();
        const rect = tip.getBoundingClientRect();
        const width = window.visualViewport?.width || innerWidth;
        const height = window.visualViewport?.height || innerHeight;
        const left = touch ? (width - rect.width) / 2 : anchor.left;
        const top = touch
            ? anchor.top > height / 2 ? 12 : height - rect.height - 12
            : anchor.top > rect.height + 16 ? anchor.top - rect.height - 8 : anchor.bottom + 8;
        tip.style.left = `${Math.max(12, Math.min(width - rect.width - 12, left)) + (window.visualViewport?.offsetLeft || 0)}px`;
        tip.style.top = `${Math.max(12, Math.min(height - rect.height - 12, top)) + (window.visualViewport?.offsetTop || 0)}px`;
        if (touch) tipTimer = window.setTimeout(hideTip, 3000);
    }

    function openDialog(title, content, html = false) {
        hideTip();
        returnFocus = document.activeElement;
        dialogTitle.textContent = title;
        if (html) dialogBody.innerHTML = content;
        else dialogBody.textContent = content;
        if (!dialog.open) dialog.showModal();
        dialogClose.focus();
    }

    function clockPickerHTML() {
        const canSelect = available("select_clock");
        const groups = new Map();
        for (const clock of view.catalog) {
            const label = clock.chapter ? `Chapter ${clock.chapter} · ${clock.chapter_name}` : "Original practice";
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label).push(clock);
        }
        const message = view.phase === "round_end" ? "Choose a clock, then everyone confirms with Next Round. This starts a new route."
            : canSelect ? "Choose a clock to start a new route. Current route progress resets."
                : "Browse only. Switch clocks before anyone looks at their cards, or during review.";
        return `<p class="take-time-picker-note" role="status">${message}</p>${[...groups].map(([label, clocks]) => `<section class="take-time-chapter"><h3>${esc(label)}</h3><div class="take-time-clock-grid">${clocks.map(clock => `<button type="button" data-tt-clock="${esc(clock.id)}" data-tt-explain="clocks" ${canSelect ? "" : "disabled"} aria-current="${view.clock.id === clock.id ? "step" : "false"}"><strong>${clock.number || "Practice"}</strong><span>${esc(clock.name)}</span><small>${view.completed.includes(clock.id) ? "✓ Passed" : view.pending_clock === clock.id ? "Proposed" : view.clock.id === clock.id ? "Current" : ""}</small></button>`).join("")}</div></section>`).join("")}`;
    }

    function openClockPicker() {
        if (!view) return;
        takeTimeExplainWidget?.exit();
        choosingClock = true;
        openDialog("Select Level · 40 Official Clocks", clockPickerHTML(), true);
    }

    clocksButton.addEventListener("click", () => { if (!explaining()) openClockPicker(); });
    function chooseClock(event) {
        const target = event.target.closest("[data-tt-clock]");
        if (!target || target.disabled || !available("select_clock") || explaining()) return;
        const clockId = target.dataset.ttClock;
        choosingClock = false;
        if (dialog.open) dialog.close();
        submit({type: "select_clock", clock_id: clockId});
    }
    dialogBody.addEventListener("click", chooseClock);
    panel.addEventListener("click", chooseClock);

    function submit(action) {
        if (pending || !view || typeof sendAction !== "function") return;
        pending = true;
        selectedCard = null;
        selectedSegment = null;
        render();
        sendAction(action);
        window.clearTimeout(pendingTimer);
        pendingTimer = window.setTimeout(() => { pending = false; render(); }, 6000);
    }

    panel.addEventListener("click", event => {
        if (event.target.closest("summary, .take-time-checks")) return;
        const target = event.target.closest("[data-tt-action]")
            || event.target.closest(".take-time-sector")?.querySelector('[data-tt-action="sector"]');
        if (!target || target.disabled || explaining()) return;
        const kind = target.dataset.ttAction;
        if (kind === "clocks") openClockPicker();
        else if (kind === "card") {
            selectedCard = selectedCard === target.dataset.card ? null : target.dataset.card;
            render();
        } else if (kind === "sector") {
            const segment = Number(target.dataset.segment);
            selectedSegment = selectedSegment === segment ? null : segment;
            render();
        } else if (kind === "ready") submit({type: "ready"});
        else if (kind === "next") submit({type: "next_round"});
        else if (kind === "choice") submit({type: "choose_next", choice: target.dataset.choice});
        else if (kind === "plan") {
            const index = Number(target.dataset.index);
            submit({type: "set_plan", segment: index, target: view.targets[index] + Number(target.dataset.delta)});
        } else if (kind === "hand") submit({type: "set_hand", segment: Number(target.dataset.segment)});
        else if ((kind === "down" || kind === "up") && selectedCard && selectedSegment !== null) {
            submit({type: "place", card_id: selectedCard, segment: selectedSegment, face_up: kind === "up"});
        }
    });

    dialogClose.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    dialog.addEventListener("close", () => { choosingClock = false; if (returnFocus?.isConnected) returnFocus.focus(); });

    document.addEventListener("pointerdown", event => {
        if (explaining() || !view || !panel.contains(event.target)) return;
        if (event.target.closest("button, input, select, summary, a, .take-time-hand-picker, .take-time-sector")) return;
        clearSelection();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Tab") inputKind = "keyboard";
        if (event.key !== "Escape" || panel.classList.contains("hidden")) return;
        if (dialog.open) return;
        if (!tip.hidden) { hideTip(); return; }
        takeTimeExplainWidget?.exit();
        clearSelection();
    });

    document.addEventListener("pointerover", event => {
        if (event.pointerType === "touch" || event.pointerType === "pen" || explaining()) return;
        if (tip.contains(event.target) || tipAnchor?.contains(event.target)) window.clearTimeout(tipHideTimer);
        const target = event.target.closest("#takeTimePanel [data-tt-tip]");
        if (target && target !== tipAnchor) { inputKind = "mouse"; showTip(target); }
    });
    document.addEventListener("pointerout", event => {
        if (inputKind === "touch" || !tipAnchor) return;
        if ((tipAnchor.contains(event.target) || tip.contains(event.target))
            && !tipAnchor.contains(event.relatedTarget) && !tip.contains(event.relatedTarget)) {
            tipHideTimer = window.setTimeout(hideTip, 150);
        }
    });
    document.addEventListener("focusin", event => {
        const target = event.target.closest("#takeTimePanel [data-tt-tip]");
        if (target && inputKind !== "touch") showTip(target);
    });
    document.addEventListener("focusout", event => {
        if (inputKind !== "touch" && tipAnchor?.contains(event.target)) hideTip();
    });
    document.addEventListener("pointerdown", event => {
        if (explaining() || panel.classList.contains("hidden")) return;
        inputKind = ["touch", "pen"].includes(event.pointerType) ? "touch" : "mouse";
        const target = event.target.closest("#takeTimePanel [data-tt-tip]");
        if (target && inputKind === "touch") {
            touchStart = {id: event.pointerId, target, x: event.clientX, y: event.clientY, moved: false};
        } else if (!target && !tip.contains(event.target)) hideTip();
    }, true);
    document.addEventListener("pointermove", event => {
        if (touchStart?.id === event.pointerId
            && Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > 10) {
            touchStart.moved = true;
            hideTip();
        }
    }, true);
    document.addEventListener("pointerup", event => {
        if (!touchStart || touchStart.id !== event.pointerId) return;
        const start = touchStart;
        touchStart = null;
        if (!start.moved && start.target.isConnected && !explaining()) showTip(start.target, true);
    }, true);
    document.addEventListener("pointercancel", () => { touchStart = null; }, true);
    document.addEventListener("click", event => {
        const target = event.target.closest("#takeTimePanel [data-tt-tip]");
        if (!target || explaining()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (inputKind !== "touch" || event.detail === 0) showTip(target);
    }, true);
    document.addEventListener("scroll", () => {
        if (touchStart) touchStart.moved = true;
        if (inputKind !== "touch") hideTip();
    }, true);
    window.addEventListener("resize", hideTip);
    window.visualViewport?.addEventListener("resize", hideTip);

    function clearState() {
        hideTip();
        view = null;
        version = null;
        selectedCard = null;
        selectedSegment = null;
        pending = false;
        planOpen = false;
        logOpen = false;
        touchStart = null;
        window.clearTimeout(pendingTimer);
        takeTimeExplainWidget?.exit();
        takeTimeHelpWidget?.close();
        takeTimeHintWidget?.close();
        if (dialog.open) dialog.close();
        panel.innerHTML = "";
    }

    window.renderTakeTimeGameState = data => {
        if (!data?.view) return;
        const nextVersion = `${data.room_id}:${data.state_version}`;
        if (version !== nextVersion) { selectedCard = null; selectedSegment = null; }
        version = nextVersion;
        view = data.view;
        pending = false;
        window.clearTimeout(pendingTimer);
        render();
        syncCurrentLevelHelp();
    };
    window.showTakeTimeHeaderActions = visible => {
        header.style.display = visible ? "flex" : "none";
        clocksButton.classList.toggle("hidden", !visible);
        if (!visible) clearState();
    };
    window.clearTakeTimeState = clearState;
    window.getTakeTimeConfig = () => ({});
    window.updateTakeTimeConfigRow = () => {};
    if (typeof socket !== "undefined") socket.on("system:error", () => {
        if (pending) { pending = false; window.clearTimeout(pendingTimer); render(); }
    });
})();
