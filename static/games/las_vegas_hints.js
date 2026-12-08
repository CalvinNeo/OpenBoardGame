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
        const model = {summary: "", items: [], caveat: say("只看你能看到的盘面，不会替你行动。预览的奖金还不是最终收入，后面还可能变。", "Uses only the board you can see and never acts for you. Previews are not final winnings and can still change.")};
        const add = (score, title, reasons, action = null) => model.items.push({score, title, reasons: reasons.filter(Boolean), action});
        const finish = () => {
            model.items.sort((first, second) => second.score - first.score);
            model.items.forEach((item, index) => { item.priority = index && item.score === model.items[index - 1].score ? model.items[index - 1].priority : index + 1; });
            return model;
        };
        if (!view) {
            model.summary = say("还未开局，准备好后由房主 Start。", "The game has not started yet. Ready up and let the host Start.");
            add(0, say("准备开局", "Prepare the game"), [say("先在 Room 里选好版本。", "Pick the edition in Room first.")]);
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
            return threat && payout(casino, view.you) ? say(`${threat.name} 还有 ${threat.remaining} 枚骰子，可能追平你。`, `${threat.name} has ${threat.remaining} dice left and may tie you.`) : "";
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
                reason = say(`${label}：占 ${occupied} 个赌场，奖励 ${cash(value)}。`, `${label}: ${occupied} casinos occupied, worth ${cash(value)}.`);
            } else if (tile.id === "high_five") {
                value = !tile.owner ? (count >= 5 ? 100000 : count * 1500) : 0;
                reason = tile.owner ? say(`${name(tile.owner)} 已经拿到 ${label} 标记，这次不会再发。`, `${name(tile.owner)} already owns the ${label} marker, so this awards nothing.`)
                    : count >= 5 ? say(`达到 ${count} 点，激活 ${label} 可拿 $100,000 标记。`, `Strength ${count} activates ${label} and claims its $100,000 marker.`)
                        : say(`${label} 需要 5 点，还差 ${5 - count}，这次拿不到 $100,000。`, `${label} needs strength five, so this placement earns no $100,000.`);
            } else if (tile.id === "jackpot") {
                value = tile.jackpot / 3;
                reason = say(`${label} 奖池 ${cash(tile.jackpot)}，两骰 12/36 中奖，不是保证。`, `${label} holds ${cash(tile.jackpot)}; 12 of 36 rolls win, not a sure thing.`);
            } else if (tile.id === "bad_luck") {
                reason = say(`${label}：${count === Math.min(...view.players.map(player => casino.dice[player.player_id] || 0)) ? "你在最少计数组，轮末可能罚 $50,000" : "不在最少计数组，暂时避开最高 $50,000"}。`, `${label}: you are ${count === Math.min(...view.players.map(player => casino.dice[player.player_id] || 0)) ? "tied for the lowest strength and risk a $50,000 fine" : "not at the lowest strength, so you avoid the $50,000 fine for now"}.`);
            } else if (tile.id === "power_play") {
                const majority = count > Math.max(casino.neutral_dice, casino.gray_dice, ...view.players.filter(player => player.player_id !== view.you).map(player => casino.dice[player.player_id] || 0));
                value = majority && tile.owner !== view.you ? 10000 : 0;
                reason = say(`${label}：${majority ? "你有独占第一，之后可指定一枚骰子投放" : "现在拿不到独占第一"}。`, `${label}: ${majority ? "you hold a sole majority and can place a chosen die later" : "this does not give you a sole majority"}.`);
            } else if (tile.id === "no_entry") {
                value = [0, 20000, 0, 30000, 0, 10000][(tile.track + 1) % 6];
                reason = say(`${label} 可封锁另一个赌场，移动封锁得 ${cash(value)}。`, `${label} can close another casino, and moving the closure pays ${cash(value)}.`);
            } else if (tile.id === "handicap") {
                const available = board.some(row => !row.closed && row.gray_dice > 0);
                value = available ? tile.spaces.cash > 0 ? 30000 : tile.spaces.chip > 0 ? 10000 : 0 : 0;
                reason = say(`${label}：${available ? `移除灰骰能拿 ${tile.spaces.cash} 现金格或 ${tile.spaces.chip} 筹码格，但可能让自己平手` : "没有可移除的灰骰"}。`, `${label}: ${available ? `removing a gray die opens ${tile.spaces.cash} cash or ${tile.spaces.chip} chip spaces but may tie you` : "no gray die can be removed"}.`);
            } else {
                const reasons = {
                    lucky_punch: ["可触发秘密猜拳，对方猜错才有奖励。", "Triggers a secret guessing game; you only win if they guess wrong."],
                    fifty_fifty: ["可触发猜大小，用两骰总数决定继续还是领取。", "Triggers Higher or Lower; the two-dice total decides."],
                    prime_time: ["轮末大钞得主可加骰，现在领先不算数。", "The final big-note winner may add dice; leading now may not last."],
                    knockout: ["可取回酒吧里的骰子，并让对手也送骰进酒吧。", "Takes your bar dice back and sends opponents' dice to the bar."],
                    block_it: ["可加一组灰骰，找一个只取消对手的平手。", "Adds gray dice; look for a tie that cancels only opponents."],
                    black_box: ["轮末大钞得主可选秘密盒，盒子内容未知。", "The final big-note winner picks a secret box with unknown contents."],
                    double_down: ["可把骰子转到 $60,000／$30,000 的独立赌局。", "May move dice to a separate $60,000/$30,000 ranking."],
                    nice_dice: ["可把一枚骰子放进按点数付费的奖励格。", "May move a die to its face-value reward space."],
                    my_choice: ["可触发随机两骰选择，结果掷出前未知。", "Triggers a choice from two random dice; the result is unknown."],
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
            add(0, say("等待状态更新", "Wait for the updated state"), [say("不要重复提交，确认后建议会自动更新。", "Do not submit twice. The advice updates once it is confirmed.")]);
        } else if (view.game_over) {
            model.summary = say("对局结束，当前没有投骰或放置行动。", "The game is over. No roll or placement is available.");
            add(0, say("查看最终排名与收入", "Review the final scores and income"), [say(`第一名：${view.winner.map(name).join("、")}。`, `Top rank: ${view.winner.map(name).join(", ")}.`)]);
        } else if (!own) {
            model.summary = say("你正在旁观，不能替玩家行动或查看秘密选择。", "You are spectating. You cannot act for a player or inspect secret choices.");
            add(0, say("观察公开盘面", "Watch the public board"), [view.phase === "round_end" ? say("等在座玩家确认本轮结算。", "Wait for the seated players to confirm the round.") : say(`现在轮到 ${name(view.current_turn)}。`, `${name(view.current_turn)} is acting now.`)]);
        } else if (view.phase === "round_end") {
            const income = view.round_summary?.earnings.find(row => row.player_id === view.you)?.amount || 0;
            model.summary = say(`本轮已结算，你的${royale ? "资产净增" : "收入"}为 ${cash(income)}。`, `The round is settled. Your ${royale ? "net change" : "income"} is ${cash(income)}.`);
            add(2, say("先核对自己的收入来源", "Review your income sources first"), [say("先核对每个赌场实际付给你的钱。", "Check what each casino actually paid you.")]);
            add(1, legal.includes("next_round") ? say(view.round === view.total_rounds ? "看完后点击 Next Round 进入最终结算" : "看完后点击 Next Round", view.round === view.total_rounds ? "Confirm Next Round to reveal final scores" : "Confirm Next Round when ready") : say("已确认，等待其他玩家", "Already confirmed: wait for the others"), [say(`已确认 ${view.next_ready.length}/${view.players.length} 人。`, `${view.next_ready.length}/${view.players.length} players have confirmed.`)], legal.includes("next_round") ? {type: "next_round"} : null);
        } else if (view.current_turn !== view.you || !legal.length) {
            model.summary = say(`等待 ${name(view.current_turn)}${view.decision ? "完成小游戏选择" : "行动"}，你现在不能提交行动。`, `Wait for ${name(view.current_turn)} to ${view.decision ? "finish the bonus choice" : "act"}. You cannot submit an action now.`);
            const vulnerable = casinos.filter(casino => payout(casino, view.you) && riskReason(casino));
            add(0, say("观察奖金与平手风险", "Watch payouts and tie risks"), vulnerable.length ? vulnerable.slice(0, 3).map(casino => `${casinoName(casino.face)}：${riskReason(casino)}`) : [say("只看公开投骰与奖金变化。秘密选择未揭晓前没有可靠答案。", "Watch public dice and payout changes. Unrevealed secret choices have no reliable answer.")]);
        } else if (view.decision && legal.includes("royale_choose")) {
            const choice = view.decision;
            const tile = tiles.find(row => row.face === choice.face);
            model.summary = say(`先完成 ${casinoName(choice.face)} 的 ${tile ? tileName(tile) : "小游戏"}。`, `Finish ${tile ? tileName(tile) : "the bonus choice"} at ${casinoName(choice.face)} first.`);
            for (const option of choice.options) {
                let score = 0;
                const reasons = [];
                let after = casinos;
                const die = pieceMap.get(option.id) || {big: option.label.includes("大骰")};
                if (option.id === "skip") {
                    reasons.push(say("保留现状，不改变赌场排名。", "Keep the board as it is and leave the casino rankings unchanged."));
                } else if (choice.kind === "fifty_fifty") {
                    const nextReward = new Map([[0, 10000], [10000, 30000], [30000, 40000], [40000, 60000]]).get(choice.reward) || 60000;
                    let wins = 0;
                    for (let first = 1; first <= 6; first++) for (let second = 1; second <= 6; second++) {
                        if (option.id === "higher" ? first + second > choice.total : first + second < choice.total) wins++;
                    }
                    score = option.id === "stop" ? choice.reward : nextReward * wins / 36;
                    reasons.push(option.id === "stop" ? say(`现在拿 ${cash(choice.reward)}，猜错或相等就归零。`, `Take ${cash(choice.reward)} now; a wrong or equal roll pays nothing.`)
                        : say(`总数 ${choice.total}，${option.id === "higher" ? "更大" : "更小"}有 ${wins}/36 种结果，赢了拿 ${cash(nextReward)}（约 ${cash(Math.round(score))}）。`, `The total is ${choice.total}; ${option.id} wins on ${wins}/36 rolls and then pays ${cash(nextReward)} (about ${cash(Math.round(score))}).`));
                } else if (choice.kind === "lucky_guess" || choice.kind === "black_pick") {
                    reasons.push(choice.kind === "lucky_guess" ? say("对方藏的数量是秘密，三种猜法一样好。", "The hidden count is secret, so every guess is equally good.") : say("只看得到数量，金额是秘密，两盒一样好。", "Only the token counts are visible; the amounts are secret, so both boxes are equally good."));
                } else if (choice.kind === "lucky_hide") {
                    score = {1: 20000, 2: 30000, 3: 40000}[option.id];
                    reasons.push(say(`对方猜错可得 ${cash(score)}，猜对就没有。`, `A wrong guess pays ${cash(score)}; a right guess pays nothing.`));
                } else if (choice.kind === "black_split") {
                    const amount = total(choice.tokens.filter((_, index) => Number(option.id) & (1 << index)));
                    const other = total(choice.tokens) - amount;
                    score = -Math.max(amount, other);
                    reasons.push(say(`两盒是 ${cash(amount)} 和 ${cash(other)}，对手最多拿 ${cash(Math.max(amount, other))}。`, `The boxes hold ${cash(amount)} and ${cash(other)}, so the opponent takes at most ${cash(Math.max(amount, other))}.`));
                } else if (choice.kind === "my_choice") {
                    const number = Number(option.id);
                    score = number <= 3 ? number * 10000 : number === 6 ? (!own.remaining || (view.tile_pieces || []).some(piece => piece.location === "golden" && piece.player_id === view.you) ? 0 : 50000) : number === 5 ? 14000 : 10000;
                    reasons.push(number <= 3 ? say(`现在拿 ${cash(number * 10000)}。`, `Take ${cash(number * 10000)} now.`) : number === 6 ? !own.remaining ? say("你没有剩余骰子，占不了金格。", "You have no dice left for the golden slot.") : say("用一枚骰子占 $60,000 金格，轮末前可能被换掉。", "Spend a die on the $60,000 golden slot; it can be replaced before settlement.") : say("这会进入下一步选择，还不是固定收入。", "This leads to another choice, not a fixed payout."));
                } else if (choice.kind === "power" || choice.kind === "manipulate") {
                    const returning = option.id.startsWith("return:");
                    const dieId = returning ? option.id.slice(7) : option.id.slice(6, option.id.lastIndexOf(":"));
                    const selectedDie = pieceMap.get(dieId) || {big: option.label.includes("大骰")};
                    const face = returning ? selectedDie.face : Number(option.id.slice(option.id.lastIndexOf(":") + 1));
                    after = casinos.map(casino => casino.face === face ? changedCasino(casino, weight(selectedDie) * (returning ? -1 : 1)) : casino);
                    score = changeValue(casinos, after) - (returning ? -1500 : weight(selectedDie) * 1500);
                    reasons.push(say(`赌场预览 ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}，${returning ? "取回的骰子要重新放" : "大骰算两点"}。`, `Casino preview ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}; ${returning ? "a retrieved die must be placed again" : "Biggy counts twice"}.`));
                    if (choice.kind === "power" && !returning) {
                        const effect = bonus(tiles.find(row => row.face === face), after);
                        score += effect.value;
                        reasons.push(effect.reason);
                    }
                } else if (choice.kind === "prime_time") {
                    const rolls = tile.last_roll;
                    after = casinos.map(casino => changedCasino(casino, rolls.filter((face, index) => face === casino.face && (Number(option.id) & (1 << index))).length));
                    score = changeValue(casinos, after);
                    reasons.push(say(`加骰后预览 ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}；不加骰可以避免平手。`, `Bonus dice change the preview ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}; adding none avoids a tie.`));
                } else if (choice.kind === "block_it" || choice.kind === "handicap") {
                    const face = Number(option.id.split(":")[choice.kind === "block_it" ? 1 : 0]);
                    after = casinos.map(casino => casino.face === face ? rankCasino(casino, casino.dice, casino.neutral_dice, casino.gray_dice + (choice.kind === "block_it" ? tile.groups[Number(option.id.split(":")[0])] : -1)) : casino);
                    const reward = option.id.endsWith(":cash") ? 30000 : option.id.endsWith(":chip") ? 10000 : option.id.endsWith(":move") ? 8000 : 0;
                    score = changeValue(casinos, after) + reward;
                    reasons.push(say(`预览 ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}${reward && !option.id.endsWith(":move") ? `，另得 ${cash(reward)}` : ""}。`, `Preview ${cash(boardIncome(casinos))} → ${cash(boardIncome(after))}${reward && !option.id.endsWith(":move") ? `, plus ${cash(reward)}` : ""}.`));
                } else if (choice.kind === "double_down") {
                    const [small, big] = option.id.split(":").map(Number);
                    const strength = small + 2 * big;
                    after = casinos.map(casino => casino.face === choice.face ? changedCasino(casino, -strength) : casino);
                    const counts = Object.fromEntries(view.players.map(player => [player.player_id, total((view.tile_pieces || []).filter(piece => piece.location === "double_down" && piece.player_id === player.player_id).map(weight))]));
                    const before = rankCasino({banknotes: [60000, 30000], dice: counts});
                    const afterDown = changedCasino(before, strength);
                    score = changeValue(casinos, after) + payout(afterDown, view.you) - payout(before, view.you) - (small + big) * 1000;
                    reasons.push(say(`赌场预览 ${cash(boardIncome(after))}，Double Down 预览 ${cash(payout(afterDown, view.you))}。`, `Casino preview ${cash(boardIncome(after))}, Double Down preview ${cash(payout(afterDown, view.you))}.`));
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
                    reasons.push(say(`奖励格值 ${cash(face * 10000)}，移骰后预览 ${cash(boardIncome(after))}。`, `The reward space pays ${cash(face * 10000)}; the preview after moving is ${cash(boardIncome(after))}.`));
                } else if (choice.kind === "golden" || choice.kind === "knockout") {
                    score = die.big ? -2000 : 0;
                    reasons.push(say("用小骰，把大骰留给赌场。", "Use a small die and keep Biggy for the casinos."));
                } else if (choice.kind === "activate_other") {
                    const effect = bonus(tiles.find(row => row.face === Number(option.id)), casinos);
                    score = effect.value;
                    reasons.push(effect.reason);
                } else if (choice.kind === "no_entry") {
                    const target = casinos.find(casino => casino.face === Number(option.id));
                    const reward = [0, 20000, 0, 30000, 0, 10000][(tile.track + 1) % 6];
                    score = payout(target, view.you) - opponentIncome([target]) * 0.4 + reward;
                    reasons.push(say(`封锁 ${casinoName(target.face)}，保住你的 ${cash(payout(target, view.you))} 预览；移动封锁另得 ${cash(reward)}。`, `Close ${casinoName(target.face)} to protect your ${cash(payout(target, view.you))} preview; moving the closure pays ${cash(reward)}.`));
                } else {
                    reasons.push(say("保留现状，不使用这项效果。", "Keep the board as it is and skip this effect."));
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
                const reasons = [say(`投入 ${ownCount} 枚自己的骰子${neutralCount ? `及 ${neutralCount} 枚白骰 ⚪` : ""}${strength > ownCount ? "（含计两点的大骰）" : ""}，预览 ${cash(before)} → ${cash(amount)}。`, `Place ${ownCount} own dice${neutralCount ? ` and ${neutralCount} neutral dice ⚪` : ""}${strength > ownCount ? " (including Biggy at strength two)" : ""}; preview ${cash(before)} → ${cash(amount)}.`),
                    tiedWith.length ? say(`${tiedWith.join("、")} 与你同为 ${after.dice[view.you]} 点，会一起平手取消。`, `You tie ${tiedWith.join(", ")} at ${after.dice[view.you]}, so everyone tied is out of this payout.`) : amount ? say("这是你按现在排名能拿的一张钞票。", "This is the one note you would get at the current ranking.") : say("现在还拿不到钞票。", "This earns no note right now."),
                    riskReason(after), effect.reason];
                const denied = opponentIncome([casino]) - opponentIncome([after]);
                if (denied > 0) reasons.push(say(`其他人在这里的奖金少了 ${cash(denied)}。`, `Other players lose ${cash(denied)} here.`));
                let score = changeValue([casino], [after]) + effect.value + fineAt(casinos) - fineAt(board) - ownCount * 2500 - neutralCount * 500;
                if (riskReason(after)) score -= amount * 0.06;
                return {score, reasons};
            };
            if (legal.includes("place")) {
                model.summary = say("骰子已掷出，比较现在能拿到的钞票和平手风险。", "Your dice are rolled. Compare the notes you can win and the tie risks.");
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
                model.summary = say(`轮到你，还剩 ${own.remaining} 枚骰子。`, `Your turn: ${own.remaining} dice left.`);
                const targets = casinos.filter(casino => !casino.closed && casino.face !== view.closed_casino).map(casino => ({casino, ...placement(casino, 1, 0, 1)})).sort((first, second) => second.score - first.score).slice(0, 2);
                add(15000, "Roll Dice", [say("先掷骰子，再从出现的点数里选。", "Roll first, then pick a face that comes up."),
                    ...targets.map(({casino}) => say(`掷出 ${casino.face} 点可考虑${casinoName(casino.face)}（最高 ${cash(Math.max(...casino.banknotes))}）。`, `If ${casino.face} comes up, consider ${casinoName(casino.face)} (top note ${cash(Math.max(...casino.banknotes))}).`))], {type: "roll"});
                if (legal.includes("royale_power")) {
                    const targets = casinos.filter(casino => !casino.closed && casino.face !== view.closed_casino).flatMap(casino => [1, ...(own.big_remaining ? [2] : [])].map(strength => ({casino, strength, ...placement(casino, 1, 0, strength)}))).sort((first, second) => second.score - first.score);
                    const best = targets[0];
                    if (best) add(best.score, say(`Power Play → ${casinoName(best.casino.face)}`, `Power Play → ${casinoName(best.casino.face)}`), [say(`跳过掷骰，直接指定一枚${best.strength === 2 ? "大骰" : "小骰"}投放，不花 Pass 筹码。`, `Skip rolling and place one ${best.strength === 2 ? "Biggy" : "small die"} directly, without spending a Pass chip.`), ...best.reasons], {type: "royale_power"});
                }
            }
            if (legal.includes("royale_pass")) {
                const free = !legal.includes("place");
                add(free ? 1 : -10000, free ? "Pass · Free" : "Pass · 1💰", [free ? say("掷出的点数都被封锁，只能免费跳过。", "Every rolled face is closed, so pass for free.") : say(`花 $10,000 保留骰子下次重掷，你现在有 ${own.chips} 枚筹码。`, `Pay $10,000 to keep the dice for a reroll; you have ${own.chips} chips.`)], {type: "royale_pass"});
                if (free) model.summary = say("当前没有可放置的点数，只能免费 Pass。", "No rolled face can be placed. A free Pass is the only action.");
            }
        }
        return finish();
    }

    window.lasVegasHintTools = {rankCasino, build};
})();
