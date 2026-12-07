(() => {
    "use strict";

    const total = values => values.reduce((amount, value) => amount + value, 0);
    const cash = amount => `$${Number(amount).toLocaleString("en-US")}`;
    const weight = die => die.big ? 2 : 1;
    const payout = (casino, playerId) => casino.payouts.find(row => row.player_id === playerId)?.amount || 0;

    function rankCasino(casino, counts = casino.dice, neutral = casino.neutral_dice, gray = casino.gray_dice) {
        const participants = Object.entries(counts).filter(([, count]) => count > 0);
        if (neutral > 0) participants.push(["__neutral__", neutral]);
        if (gray > 0) participants.push(["__gray__", gray]);
        const frequencies = new Map();
        participants.forEach(([, count]) => frequencies.set(count, (frequencies.get(count) || 0) + 1));
        const tied = participants.filter(([, count]) => frequencies.get(count) > 1).map(([playerId]) => playerId);
        const ranked = participants.filter(([, count]) => frequencies.get(count) === 1).sort((first, second) => second[1] - first[1]);
        const notes = casino.banknotes.slice().sort((first, second) => second - first);
        return {...casino, dice: {...counts}, neutral_dice: neutral || 0, gray_dice: gray || 0, tied_players: tied,
            payouts: ranked.slice(0, notes.length).map(([playerId, count], index) => ({player_id: playerId, dice: count, amount: notes[index]}))};
    }

    function build(view, {language = "zh", pending = false} = {}) {
        const say = (zh, en) => language === "en" ? en : zh;
        const model = {summary: "", items: [], caveat: say("仅依据你可见的盘面和合法行动进行启发式排序，不会自动操作。奖金预览不是最终收益，后续投骰和小游戏仍可能改变结果。", "Heuristic priorities use only your visible board and legal actions. Nothing is played automatically. Payout previews are not guaranteed winnings: later dice and bonus games can change them.")};
        const add = (score, title, reasons, action = null) => model.items.push({score, title, reasons: reasons.filter(Boolean), action});
        const finish = () => {
            model.items.sort((first, second) => second.score - first.score);
            model.items.forEach((item, index) => { item.priority = index && item.score === model.items[index - 1].score ? model.items[index - 1].priority : index + 1; });
            return model;
        };
        if (!view) {
            model.summary = say("还未开局。先在 Room 中选择版本并准备，由房主 Start。", "The game has not started. Choose the edition and get ready in Room, then let the host Start.");
            add(0, say("准备开局", "Prepare the game"), [say("基础版与白骰变体进行 4 轮，Royale 进行 3 轮。开局后不能切换版本。", "Classic and the neutral-dice variant last four rounds. Royale lasts three. The edition cannot change after starting.")]);
            return finish();
        }
        const legal = view.legal_actions || [];
        const own = view.players.find(row => row.player_id === view.you);
        const royale = view.edition === "royale";
        const name = playerId => playerId === "__neutral__" ? say("中立骰 ⚪", "Neutral dice ⚪") : playerId === "__gray__" ? say("灰骰 ⬜", "Gray dice ⬜") : view.players.find(row => row.player_id === playerId)?.name || say("其他玩家", "Another player");
        const casinoName = face => say(`赌场 ${face}`, `Casino ${face}`);
        const casinos = view.casinos.map(casino => rankCasino(casino));
        const tiles = view.tiles || [];
        const pieceMap = new Map([...(view.roll_pieces || []), ...(view.tile_pieces || []), ...casinos.flatMap(casino => casino.pieces || [])].map(die => [die.id, die]));
        const tileName = tile => language === "en" ? tile.name.split(" · ")[0] : tile.name;
        const boardIncome = board => total(board.map(casino => payout(casino, view.you)));
        const opponentIncome = board => total(board.flatMap(casino => casino.payouts).filter(row => row.player_id !== view.you && view.players.some(player => player.player_id === row.player_id)).map(row => row.amount));
        const changeValue = (before, after) => boardIncome(after) - boardIncome(before) + 0.12 * (opponentIncome(before) - opponentIncome(after));
        const changedCasino = (casino, extra) => rankCasino(casino, {...casino.dice, [view.you]: Math.max(0, (casino.dice[view.you] || 0) + extra)});
        const fineAt = board => total(tiles.filter(tile => tile.id === "bad_luck").map(tile => {
            const counts = board.find(casino => casino.face === tile.face).dice;
            return counts[view.you] === Math.min(...view.players.map(player => counts[player.player_id] || 0)) ? Math.min(50000, view.your_total || 0) : 0;
        }));
        const riskReason = casino => {
            const count = casino.dice[view.you] || 0;
            const threat = view.players.find(player => player.player_id !== view.you && count > (casino.dice[player.player_id] || 0)
                && count - (casino.dice[player.player_id] || 0) <= player.remaining + (player.big_remaining ? 1 : 0));
            return threat && payout(casino, view.you) ? say(`${threat.name} 还有 ${threat.remaining} 枚骰子，仍可能追平你的 ${count} 点计数。`, `${threat.name} has ${threat.remaining} dice left and may still tie your strength of ${count}.`) : "";
        };
        const bonus = (tile, board) => {
            if (!tile) return {value: 0, reason: ""};
            const casino = board.find(row => row.face === tile.face);
            const count = casino.dice[view.you] || 0;
            const label = tileName(tile);
            let value = 0, reason = "";
            if (tile.id === "pay_day") {
                const occupied = board.filter(row => row.dice[view.you] > 0).length;
                value = occupied * 10000;
                reason = say(`${label}：投放后占据 ${occupied} 个赌场，本次奖励 ${cash(value)} 等值现金或筹码。`, `${label}: after placing, you occupy ${occupied} casinos and receive ${cash(value)} in cash or chips.`);
            } else if (tile.id === "high_five") {
                value = !tile.owner ? (count >= 5 ? 100000 : count * 1500) : 0;
                reason = tile.owner ? say(`${label} 标记已属于 ${name(tile.owner)}，本次不会再发一个标记。`, `${name(tile.owner)} already owns the ${label} marker. This placement cannot award another.`)
                    : count >= 5 ? say(`达到 ${count} 点计数，激活 ${label} 可取得不可抢走的 $100,000 轮末奖励标记。`, `Strength ${count} activates ${label} and claims its permanent $100,000 end-of-round marker.`)
                        : say(`${label} 需要 5 点计数，目前还差 ${5 - count}，不能把 $100,000 算作本次收入。`, `${label} needs strength five. You still need ${5 - count}, so its $100,000 is not income from this placement.`);
            } else if (tile.id === "jackpot") {
                value = tile.jackpot / 3;
                reason = say(`${label} 当前奖池 ${cash(tile.jackpot)}，两骰有 12/36 的组合中奖，不是保证获得。`, `${label} has a ${cash(tile.jackpot)} jackpot. Twelve of 36 two-dice outcomes win, not a guaranteed reward.`);
            } else if (tile.id === "bad_luck") {
                reason = say(`${label}：目前${count === Math.min(...view.players.map(player => casino.dice[player.player_id] || 0)) ? "仍在最少计数组，轮末可能支付最多 $50,000" : "不在最少计数组，暂时避开最高 $50,000 罚金"}，最终以轮末为准。`, `${label}: you are ${count === Math.min(...view.players.map(player => casino.dice[player.player_id] || 0)) ? "still tied for the lowest strength and risk a fine up to $50,000" : "not currently at the lowest strength, avoiding the potential $50,000 fine"}. This can change before settlement.`);
            } else if (tile.id === "power_play") {
                const majority = count > Math.max(casino.neutral_dice, casino.gray_dice, ...view.players.filter(player => player.player_id !== view.you).map(player => casino.dice[player.player_id] || 0));
                value = majority && tile.owner !== view.you ? 10000 : 0;
                reason = say(`${label}：${majority ? "本次可保持或取得独占第一，之后掷骰前可指定投放一枚骰子" : "目前不能取得独占第一"}。`, `${label}: ${majority ? "you have a sole majority and can retain or claim the marker for a chosen one-die placement before a later roll" : "this does not give you a sole majority"}.`);
            } else if (tile.id === "no_entry") {
                value = [0, 20000, 0, 30000, 0, 10000][(tile.track + 1) % 6];
                reason = say(`${label} 可封锁另一个赌场保护局面，移动封锁后的本次轨道奖励为 ${cash(value)}。`, `${label} can close another casino to protect the board. Moving the closure pays ${cash(value)} at the next track space.`);
            } else if (tile.id === "handicap") {
                const available = board.some(row => !row.closed && row.gray_dice > 0);
                value = available ? tile.spaces.cash > 0 ? 30000 : tile.spaces.chip > 0 ? 10000 : 0 : 0;
                reason = say(`${label} ${available ? `可移除灰骰，剩余现金格 ${tile.spaces.cash}、筹码格 ${tile.spaces.chip}；还需检查移除后是否造成自己平手` : "当前没有可移除的未封锁灰骰"}。`, `${label}: ${available ? `${tile.spaces.cash} cash and ${tile.spaces.chip} chip spaces remain. Removing a gray die can also create a tie for you` : "no gray die can be removed from an open casino"}.`);
            } else {
                const reasons = {
                    lucky_punch: ["可触发秘密猜拳，猜错才发奖励，无法知道对手会猜什么。", "Triggers a secret guessing game. Rewards require a wrong guess, and the opponent's guess is unknown."],
                    fifty_fifty: ["可触发猜大小，之后按公开的两骰总点数决定继续还是领取。", "Triggers Higher or Lower. Use the public two-dice total to decide whether to continue or collect."],
                    prime_time: ["轮末大钞得主可额外加骰；目前领先也不保证轮末仍领先。", "The final large-note winner may add bonus dice. A current lead does not guarantee this benefit."],
                    knockout: ["可取回自己酒吧中的骰子，并要求其他玩家送骰入酒吧。酒吧骰子不参与赌场奖金。", "Retrieves your bar dice and sends eligible opponents' dice to the bar. Bar dice earn no casino payout."],
                    block_it: ["可选一组灰骰投放，后续优先检查能否取消对手而不让自己平手。", "Adds a gray-dice group. Look for a tie that cancels opponents without cancelling yourself."],
                    black_box: ["轮末大钞得主可选秘密盒，盒子内容未知，不能把奖励当作固定收入。", "The final large-note winner chooses a secret box. Its unknown contents are not guaranteed income."],
                    double_down: ["可把本赌场骰子转到独立赌局争夺 $60,000／$30,000，需要比较转移后两处奖金。", "May transfer casino dice to a separate $60,000/$30,000 ranking. Compare both payouts before moving dice."],
                    nice_dice: ["可把符合条件的一枚骰子放入按点数付费的奖励格，需要权衡赌场计数损失。", "May move an eligible die to its face-value reward space. Weigh the loss of casino strength."],
                    my_choice: ["可触发随机两骰选择，包括即时奖励或轮末金格，具体结果掷出前未知。", "Triggers a choice from two random dice, including immediate rewards or the golden slot. The results are not yet known."],
                };
                const pair = reasons[tile.id];
                reason = pair ? `${label}：${say(...pair)}` : "";
                value = ["lucky_punch", "fifty_fifty", "nice_dice", "my_choice"].includes(tile.id) ? 7000 : 0;
                if (tile.id === "prime_time" || tile.id === "black_box") value = casino.payouts[0]?.player_id === view.you ? 5000 : 0;
            }
            return {value, reason};
        };

        if (pending) {
            model.summary = say("操作已发送，正在等待服务器确认。", "Your action has been sent. Wait for the server to confirm it.");
            add(0, say("等待状态更新", "Wait for the updated state"), [say("不要重复提交。确认后 Hint 会自动改为新局势的建议。", "Do not submit twice. Hint updates automatically when the next state arrives.")]);
        } else if (view.game_over) {
            model.summary = say("对局结束，当前没有投骰或放置行动。", "The game is over. No roll or placement is available.");
            add(0, say("查看最终排名与收入", "Review the final scores and income"), [say(`最高名次：${view.winner.map(name).join("、")}。比较总金额，平手再比较钞票${royale ? "加筹码" : ""}数量。`, `Top rank: ${view.winner.map(name).join(", ")}. Compare total money, then note${royale ? " plus chip" : ""} count to break ties.`)]);
        } else if (!own) {
            model.summary = say("你正在旁观，不能替玩家行动或查看秘密选择。", "You are spectating. You cannot act for a player or inspect secret choices.");
            add(0, say("观察公开盘面", "Watch the public board"), [view.phase === "round_end" ? say("可以核对本轮每人的收入来源，等待在座玩家确认。", "Review the public income breakdown while seated players confirm.") : say(`当前行动者：${name(view.current_turn)}。观察平手取消、公开奖金和剩余骰子。`, `Current actor: ${name(view.current_turn)}. Watch ties, public payouts and remaining dice.`)]);
        } else if (view.phase === "round_end") {
            const income = view.round_summary?.earnings.find(row => row.player_id === view.you)?.amount || 0;
            model.summary = say(`本轮已结算，你的${royale ? "资产净增" : "收入"}为 ${cash(income)}。`, `The round is settled. Your ${royale ? "net change" : "income"} is ${cash(income)}.`);
            add(2, say("先核对自己的收入来源", "Review your income sources first"), [say("查看每个赌场的实付奖金、平手取消和回收，豪华版另核对小游戏及支出。", "Check actual casino payments, ties and returned notes, plus bonuses and expenses in Royale.")]);
            add(1, legal.includes("next_round") ? say(view.round === view.total_rounds ? "看完后点击 Next Round 进入最终结算" : "看完后点击 Next Round", view.round === view.total_rounds ? "Confirm Next Round to reveal final scores" : "Confirm Next Round when ready") : say("已确认，等待其他玩家", "Already confirmed: wait for the others"), [say(`已确认 ${view.next_ready.length}/${view.players.length} 人，所有人确认后才继续。`, `${view.next_ready.length}/${view.players.length} players have confirmed. Play resumes only after everyone confirms.`)], legal.includes("next_round") ? {type: "next_round"} : null);
        } else if (view.current_turn !== view.you || !legal.length) {
            model.summary = say(`等待 ${name(view.current_turn)}${view.decision ? "完成小游戏选择" : "行动"}，你现在不能提交行动。`, `Wait for ${name(view.current_turn)} to ${view.decision ? "finish the bonus choice" : "act"}. You cannot submit an action now.`);
            const vulnerable = casinos.filter(casino => payout(casino, view.you) && riskReason(casino));
            add(0, say("观察奖金与平手风险", "Watch payouts and tie risks"), vulnerable.length ? vulnerable.slice(0, 3).map(casino => `${casinoName(casino.face)}：${riskReason(casino)}`) : [say("只看公开投骰与奖金变化。秘密选择未揭晓前没有可靠答案。", "Watch public dice and payout changes. Unrevealed secret choices have no reliable answer.")]);
        } else if (view.decision && legal.includes("royale_choose")) {
            const choice = view.decision;
            const tile = tiles.find(row => row.face === choice.face);
            model.summary = say(`先完成${casinoName(choice.face)}的 ${tile ? tileName(tile) : "小游戏"} 选择，再继续常规回合。`, `Finish ${tile ? tileName(tile) : "the bonus choice"} at ${casinoName(choice.face)} before normal play continues.`);
            for (const option of choice.options) {
                let score = 0;
                const reasons = [];
                let after = casinos;
                const die = pieceMap.get(option.id) || {big: option.label.includes("大骰")};
                if (option.id === "skip") {
                    reasons.push(say("保留现有盘面，不使用这项可选效果，也不改变赌场排名。", "Keep the board unchanged and decline the optional effect without changing casino rankings."));
                } else if (choice.kind === "fifty_fifty") {
                    const nextReward = new Map([[0, 10000], [10000, 30000], [30000, 40000], [40000, 60000]]).get(choice.reward) || 60000;
                    let wins = 0;
                    for (let first = 1; first <= 6; first++) for (let second = 1; second <= 6; second++) {
                        if (option.id === "higher" ? first + second > choice.total : first + second < choice.total) wins++;
                    }
                    score = option.id === "stop" ? choice.reward : nextReward * wins / 36;
                    reasons.push(option.id === "stop" ? say(`立即保留 ${cash(choice.reward)} 等值奖励，避免猜错或相等归零。`, `Collect ${cash(choice.reward)} now instead of risking a wrong or equal roll.`)
                        : say(`当前两骰总数 ${choice.total}，${option.id === "higher" ? "更大" : "更小"}有 ${wins}/36 种结果。下一档 ${cash(nextReward)}，按下一次成功后立即领取估算 ${cash(Math.round(score))}，相等也算输。`, `The current total is ${choice.total}. ${option.id} wins on ${wins}/36 outcomes. The next reward is ${cash(nextReward)}: ${cash(Math.round(score))} expected if collected after the next success. Equal totals lose.`));
                } else if (choice.kind === "lucky_guess" || choice.kind === "black_pick") {
                    reasons.push(choice.kind === "lucky_guess" ? say("对方藏的数量是秘密，公开盘面无法区分 1、2、3，三种猜法同优先级。", "The hidden count is secret. Public information cannot distinguish one, two or three, so all guesses have equal priority.") : say("你只知道标记数量，不知道金额。数量多不代表价值高，两盒同优先级，不猜测隐藏内容。", "Only token counts are visible, not values. More tokens do not imply more money. Both boxes have equal priority: their contents are unknown."));
                } else if (choice.kind === "lucky_hide") {
                    score = {1: 20000, 2: 30000, 3: 40000}[option.id];
                    reasons.push(say(`对方猜错可得 ${cash(score)}。这里只按潜在奖励排序，对方猜法未知，不能保证收益。`, `A wrong opposing guess pays ${cash(score)}. Ranked by potential reward only: the guess is unknown and winnings are not guaranteed.`));
                } else if (choice.kind === "black_split") {
                    const amount = total(choice.tokens.filter((_, index) => Number(option.id) & (1 << index)));
                    const other = total(choice.tokens) - amount;
                    score = -Math.max(amount, other);
                    reasons.push(say(`两盒金额 ${cash(amount)}／${cash(other)}，对手无论选哪盒都最多拿 ${cash(Math.max(amount, other))}。按压低最坏损失排序，但不预测对方选择。`, `The boxes contain ${cash(amount)} and ${cash(other)}. The opponent can receive at most ${cash(Math.max(amount, other))}. Ranked to limit worst-case loss, not to predict the choice.`));
                } else if (choice.kind === "my_choice") {
                    const number = Number(option.id);
                    score = number <= 3 ? number * 10000 : number === 6 ? (!own.remaining || (view.tile_pieces || []).some(piece => piece.location === "golden" && piece.player_id === view.you) ? 0 : 50000) : number === 5 ? 14000 : 10000;
                    reasons.push(number <= 3 ? say(`立即领取 ${cash(number * 10000)} 等值奖励。`, `Receive ${cash(number * 10000)} immediately.`) : number === 6 ? !own.remaining ? say("你没有剩余骰子，无法占据金格，此项不会增加收入。", "You have no remaining die for the golden slot, so this option adds no income.") : say("可用一枚剩余骰子占据 $60,000 金格；轮末前可能被替换，且要牺牲这枚骰子的其他用途。", "Use a remaining die for the $60,000 golden slot. It may be replaced before settlement and costs another use of that die.") : say("此项进入后续选择，价值取决于可调整的骰子或另一块小游戏，不能当作固定现金。", "This leads to another choice. Its value depends on dice adjustments or the other tile, not a fixed cash payment."));
                } else if (choice.kind === "power" || choice.kind === "manipulate") {
                    const returning = option.id.startsWith("return:");
                    const dieId = returning ? option.id.slice(7) : option.id.slice(6, option.id.lastIndexOf(":"));
                    const selectedDie = pieceMap.get(dieId) || {big: option.label.includes("大骰")};
                    const face = returning ? selectedDie.face : Number(option.id.slice(option.id.lastIndexOf(":") + 1));
                    after = casinos.map(casino => casino.face === face ? changedCasino(casino, weight(selectedDie) * (returning ? -1 : 1)) : casino);
                    score = changeValue(casinos, after) - (returning ? -1500 : weight(selectedDie) * 1500);
                    reasons.push(say(`调整前赌场预览合计 ${cash(boardIncome(casinos))} → 调整后 ${cash(boardIncome(after))}。${returning ? "取回后要等以后重新投放。" : "大骰计两点。"}`, `Casino previews change from ${cash(boardIncome(casinos))} to ${cash(boardIncome(after))}. ${returning ? "Retrieved dice must be placed again later." : "Biggy counts twice."}`));
                    if (choice.kind === "power" && !returning) {
                        const effect = bonus(tiles.find(row => row.face === face), after);
                        score += effect.value;
                        reasons.push(effect.reason);
                    }
                } else if (choice.kind === "prime_time") {
                    const rolls = tile.last_roll;
                    after = casinos.map(casino => changedCasino(casino, rolls.filter((face, index) => face === casino.face && (Number(option.id) & (1 << index))).length));
                    score = changeValue(casinos, after);
                    reasons.push(say(`额外骰后赌场预览合计 ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}。可以不加骰，避免制造平手，不触发小游戏。`, `Bonus dice change casino previews from ${cash(boardIncome(casinos))} to ${cash(boardIncome(after))}. Skipping can avoid a tie. No bonus game is activated.`));
                } else if (choice.kind === "block_it" || choice.kind === "handicap") {
                    const face = Number(option.id.split(":")[choice.kind === "block_it" ? 1 : 0]);
                    after = casinos.map(casino => casino.face === face ? rankCasino(casino, casino.dice, casino.neutral_dice, casino.gray_dice + (choice.kind === "block_it" ? tile.groups[Number(option.id.split(":")[0])] : -1)) : casino);
                    const reward = option.id.endsWith(":cash") ? 30000 : option.id.endsWith(":chip") ? 10000 : option.id.endsWith(":move") ? 8000 : 0;
                    score = changeValue(casinos, after) + reward;
                    reasons.push(say(`灰骰变化后赌场预览合计 ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}${reward && !option.id.endsWith(":move") ? `，另得 ${cash(reward)} 奖励` : ""}。灰骰和白骰独立参与平手。`, `Gray dice change casino previews from ${cash(boardIncome(casinos))} to ${cash(boardIncome(after))}${reward && !option.id.endsWith(":move") ? `, plus a ${cash(reward)} reward` : ""}. Gray and neutral dice tie independently.`));
                } else if (choice.kind === "double_down") {
                    const [small, big] = option.id.split(":").map(Number);
                    const strength = small + 2 * big;
                    after = casinos.map(casino => casino.face === choice.face ? changedCasino(casino, -strength) : casino);
                    const counts = Object.fromEntries(view.players.map(player => [player.player_id, total((view.tile_pieces || []).filter(piece => piece.location === "double_down" && piece.player_id === player.player_id).map(weight))]));
                    const before = rankCasino({banknotes: [60000, 30000], dice: counts});
                    const afterDown = changedCasino(before, strength);
                    score = changeValue(casinos, after) + payout(afterDown, view.you) - payout(before, view.you) - (small + big) * 1000;
                    reasons.push(say(`转移后赌场预览 ${cash(boardIncome(after))}，额外赌局预览 ${cash(payout(afterDown, view.you))}。两处分别比较排名，同数均取消。`, `After transfer: ${cash(boardIncome(after))} in casino previews and ${cash(payout(afterDown, view.you))} in Double Down. Rankings and ties are separate.`));
                } else if (choice.kind === "nice_dice" && option.id !== "skip") {
                    const face = die.face;
                    after = casinos.map(casino => {
                        const counts = {...casino.dice};
                        if (die.location === `casino:${casino.face}`) counts[view.you] -= weight(die);
                        const previous = (view.tile_pieces || []).find(piece => piece.location === `nice:${face}`);
                        if (previous && casino.face === face) counts[previous.player_id] = (counts[previous.player_id] || 0) + weight(previous);
                        return rankCasino(casino, counts);
                    });
                    const previous = (view.tile_pieces || []).find(piece => piece.location === `nice:${face}`);
                    score = changeValue(casinos, after) + (previous?.player_id === view.you ? 0 : face * 10000) - (die.location === "supply" ? 2000 : 0);
                    reasons.push(say(`奖励格轮末值 ${cash(face * 10000)}，移骰后赌场预览合计 ${cash(boardIncome(after))}。格子还可能被替换，原占位骰子会回同号赌场。`, `The reward space pays ${cash(face * 10000)} at settlement. Casino previews after moving: ${cash(boardIncome(after))}. Another die may replace it and send its occupant to the matching casino.`));
                } else if (choice.kind === "golden" || choice.kind === "knockout") {
                    score = die.big ? -2000 : 0;
                    reasons.push(say("优先使用小骰，保留大骰在赌场计两点的能力。这里大骰仍只占一个格子。", "Prefer a small die and preserve Biggy's two-strength casino value. Biggy still occupies only one space here."));
                } else if (choice.kind === "activate_other") {
                    const effect = bonus(tiles.find(row => row.face === Number(option.id)), casinos);
                    score = effect.value;
                    reasons.push(effect.reason);
                } else if (choice.kind === "no_entry") {
                    const target = casinos.find(casino => casino.face === Number(option.id));
                    const reward = [0, 20000, 0, 30000, 0, 10000][(tile.track + 1) % 6];
                    score = payout(target, view.you) - opponentIncome([target]) * 0.4 + reward;
                    reasons.push(say(`封锁 ${casinoName(target.face)}，保护你当前 ${cash(payout(target, view.you))} 的预览，但也保护其他人的排名。移动封锁另得 ${cash(reward)} 轨道奖励，原封锁解除。`, `Close ${casinoName(target.face)} to protect your ${cash(payout(target, view.you))} preview, but also freeze other rankings. Moving the closure pays ${cash(reward)} on the track and reopens the old casino.`));
                } else {
                    reasons.push(say("保留现有盘面，不使用这项可选效果。", "Keep the board unchanged and decline the optional effect."));
                }
                score += fineAt(casinos) - fineAt(after);
                add(score, option.label, reasons, {type: "royale_choose", option: option.id});
            }
        } else {
            const placement = (casino, ownCount, neutralCount, strength) => {
                const after = rankCasino(casino, {...casino.dice, [view.you]: (casino.dice[view.you] || 0) + strength}, casino.neutral_dice + neutralCount);
                const board = casinos.map(row => row.face === casino.face ? after : row);
                const before = payout(casino, view.you), amount = payout(after, view.you);
                const effect = bonus(tiles.find(tile => tile.face === casino.face), board);
                const tiedWith = [...view.players.map(player => [player.player_id, after.dice[player.player_id]]), ["__neutral__", after.neutral_dice], ["__gray__", after.gray_dice]].filter(([playerId, count]) => playerId !== view.you && count && count === after.dice[view.you]).map(([playerId]) => name(playerId));
                const reasons = [say(`投入 ${ownCount} 枚自己的骰子${neutralCount ? `及 ${neutralCount} 枚白骰 ⚪` : ""}${strength > ownCount ? "（含计两点的大骰）" : ""}，你的赌场预览 ${cash(before)} → ${cash(amount)}。`, `Place ${ownCount} own dice${neutralCount ? ` and ${neutralCount} neutral dice ⚪` : ""}${strength > ownCount ? " (including Biggy at strength two)" : ""}. Your casino preview: ${cash(before)} → ${cash(amount)}.`),
                    tiedWith.length ? say(`与你同为 ${after.dice[view.you]} 点的 ${tiedWith.join("、")} 会一起平手取消，当前拿不到奖金。`, `You tie ${tiedWith.join(", ")} at strength ${after.dice[view.you]}. All tied participants are eliminated from this payout.`) : amount ? say("这是你按当前排名可得的一张钞票，不是整个赌场奖池。", "This is your one note at the current ranking, not the whole casino pool.") : say("当前没有取得钞票的位置，需要依靠后续局势改善。", "This does not currently earn a note. It needs a later improvement to pay."),
                    riskReason(after), effect.reason];
                const denied = opponentIncome([casino]) - opponentIncome([after]);
                if (denied > 0) reasons.push(say(`其他玩家在此处的奖金预览合计减少 ${cash(denied)}，但未到轮末仍可改变。`, `Other players' combined payout preview here drops by ${cash(denied)}, but can still change before settlement.`));
                let score = changeValue([casino], [after]) + effect.value + fineAt(casinos) - fineAt(board) - ownCount * 2500 - neutralCount * 500;
                if (riskReason(after)) score -= amount * 0.06;
                return {score, reasons};
            };
            if (legal.includes("place")) {
                model.summary = say("骰子已掷出。优先比较现在能拿到的钞票、平手风险、投入成本和小游戏效果。", "Your dice are rolled. Compare the available notes, tie risks, dice cost and bonus effects.");
                for (const casino of casinos) {
                    const ownCount = (view.roll.own || []).filter(face => face === casino.face).length;
                    const neutralCount = (view.roll.neutral || []).filter(face => face === casino.face).length;
                    if ((!ownCount && !neutralCount) || casino.closed || casino.face === view.closed_casino) continue;
                    const strength = royale ? total(view.roll_pieces.filter(die => die.face === casino.face).map(weight)) : ownCount;
                    const advice = placement(casino, ownCount, neutralCount, strength);
                    add(advice.score, say(`投放 ${casino.face} 点 → ${casinoName(casino.face)}`, `Place face ${casino.face} → ${casinoName(casino.face)}`), advice.reasons, {type: "place", face: casino.face});
                }
            }
            if (legal.includes("roll")) {
                model.summary = say(`轮到你，剩余 ${own.remaining} 枚自己的骰子。尚未掷出的点数未知。`, `Your turn: ${own.remaining} own dice remain. The unrolled faces are unknown.`);
                const targets = casinos.filter(casino => !casino.closed && casino.face !== view.closed_casino).map(casino => ({casino, ...placement(casino, 1, 0, 1)})).sort((first, second) => second.score - first.score).slice(0, 2);
                add(15000, "Roll Dice", [say("先掷出全部剩余骰子，再从实际出现的点数中选择，不能直接指定某个点数。", "Roll all remaining dice, then choose a face that actually appears. You cannot pick an unrolled face."),
                    ...targets.map(({casino}) => say(`若掷出 ${casino.face} 点，可关注${casinoName(casino.face)}，目前最高钞票 ${cash(Math.max(...casino.banknotes))}。`, `If face ${casino.face} appears, consider ${casinoName(casino.face)}: its largest note is ${cash(Math.max(...casino.banknotes))}.`))], {type: "roll"});
                if (legal.includes("royale_power")) {
                    const targets = casinos.filter(casino => !casino.closed && casino.face !== view.closed_casino).flatMap(casino => [1, ...(own.big_remaining ? [2] : [])].map(strength => ({casino, strength, ...placement(casino, 1, 0, strength)}))).sort((first, second) => second.score - first.score);
                    const best = targets[0];
                    if (best) add(best.score, say(`Power Play → ${casinoName(best.casino.face)}`, `Power Play → ${casinoName(best.casino.face)}`), [say(`可跳过掷骰，进入选择后直接指定一枚${best.strength === 2 ? "大骰" : "小骰"}投放，不花 Pass 筹码。`, `Skip rolling and choose one ${best.strength === 2 ? "Biggy" : "small die"} for a chosen placement, without spending a Pass chip.`), ...best.reasons], {type: "royale_power"});
                }
            }
            if (legal.includes("royale_pass")) {
                const free = !legal.includes("place");
                add(free ? 1 : -10000, free ? "Pass · Free" : "Pass · 1💰", [free ? say("只掷出了被封锁的点数，本回合无法放置。免费跳过，保留骰子。", "All rolled dice match the closed casino. You cannot place them. Pass for free and retain the dice.") : say(`花 1 枚筹码（$10,000），保留骰子到下回合重掷。你目前有 ${own.chips} 枚，只有避免损失值得该成本时才优先考虑；重掷不保证更好。`, `Spend one chip ($10,000) to retain the dice for a later reroll. You have ${own.chips}. Prefer this only when avoiding a loss justifies the cost. A reroll is not guaranteed to improve it.`)], {type: "royale_pass"});
                if (free) model.summary = say("当前没有可放置的点数，只能免费 Pass。", "No rolled face can be placed. A free Pass is the only action.");
            }
        }
        return finish();
    }

    window.lasVegasHintTools = {rankCasino, build};
})();
