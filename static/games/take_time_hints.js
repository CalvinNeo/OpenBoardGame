(function (root) {
    "use strict";

    function cardValue(card, view) {
        if (!view.result && !card.face_up && card.owner !== view.you) return null;
        return Number.isInteger(card.value) ? card.value : null;
    }

    function pileFacts(cards, view) {
        const values = cards.map(card => cardValue(card, view));
        const known = values.filter(value => value !== null);
        const hidden = values.length - known.length;
        const sum = known.reduce((total, value) => total + value, 0);
        return { low: sum + hidden, high: sum + hidden * 12, hidden, values };
    }

    function boardPenalty(board, rules, view) {
        return board.reduce((total, cards, index) => {
            const rule = rules[index];
            const facts = pileFacts(cards, view);
            const count = rule.count ?? rule.colors?.length;
            let penalty = count != null ? Math.max(0, cards.length - count) * 100 : 0;
            if (rule.colors) {
                for (const color of ["solar", "lunar"]) {
                    penalty += Math.max(0, cards.filter(card => card.color === color).length - rule.colors.filter(required => required === color).length) * 100;
                }
            }
            penalty += facts.values.filter(value => value !== null && rule.forbidden?.includes(value)).length * 100;
            const upper = Math.min(view.clock.cap ?? Infinity, rule.range?.[1] ?? Infinity);
            penalty += Math.max(0, facts.low - upper) * 30;
            if (count != null && cards.length === count && rule.range) penalty += Math.max(0, rule.range[0] - facts.high) * 30;
            return total + penalty;
        }, 0);
    }

    function placementOptions(view, own, selection, text) {
        const basePenalty = boardPenalty(view.board, view.clock.segments, view);
        const options = [];
        const remaining = view.players.reduce((total, player) => total + player.hand.length + player.reserve.length, 0);
        const empty = view.board.filter(cards => !cards.length).length;
        const legalCards = own.hand.filter(card => view.legal_card_ids.includes(card.id) && Number.isInteger(card.value));
        const selected = legalCards.find(card => card.id === selection.card);
        const segments = view.legal_segments.includes(selection.segment) ? [selection.segment] : view.legal_segments;
        for (const card of selected ? [selected] : legalCards) {
            for (const segment of segments) {
                const rule = view.clock.segments[segment];
                if (rule.blocked || view.second_hand != null && [view.second_hand, (view.second_hand + 3) % 6].includes(segment)) continue;
                const board = view.board.map((cards, index) => index === segment ? [...cards, { ...card, owner: view.you }] : cards);
                const rotation = rule.rotate || 0;
                const rules = view.clock.segments.map((entry, index) => view.clock.segments[(index - rotation + 6) % 6]);
                const start = (view.hand_segment + (!view.clock.movable_hand ? rotation : 0) + 6) % 6;
                const order = (segment - start + 6) % 6;
                const facts = pileFacts(board[segment], view);
                const target = view.targets[order];
                const count = rules[segment].count ?? rules[segment].colors?.length;
                const metric = view.clock.metric === "difference"
                    ? facts.values.length === 2 && !facts.hidden ? Math.abs(facts.values[0] - facts.values[1]) : null
                    : (facts.low + facts.high) / 2;
                const pairGap = view.clock.metric === "difference" && facts.values.length === 1
                    ? Math.min(...own.hand.filter(other => other.id !== card.id && Number.isInteger(other.value)).map(other => Math.abs(Math.abs(other.value - card.value) - target)), 6)
                    : 0;
                const conflicts = boardPenalty(board, rules, view) - basePenalty;
                const draws = rule.draw && view.deck_count > 0;
                let score = -(metric == null ? pairGap : Math.abs(metric - target)) - Math.max(0, conflicts);
                if (!view.board[segment].length) score += 8;
                if (count != null && board[segment].length === count) score += 3;
                if (remaining <= empty && view.board[segment].length && !draws) score -= 80;
                if (rule.colors?.includes(card.color)) score += 4;
                if (rules[segment].closest != null) score -= Math.abs((facts.low + facts.high) / 2 - rules[segment].closest);
                if (rules[segment].extreme === "lowest" || card.color === "solar" && ["solar_lowest", "both"].includes(rules[segment].suit_extreme)) score += (13 - card.value) / 2;
                if (rules[segment].extreme === "highest" || card.color === "lunar" && ["lunar_highest", "both"].includes(rules[segment].suit_extreme)) score += card.value / 2;
                if (view.clock.spread != null) {
                    const known = board.map(cards => pileFacts(cards, view)).filter((entry, index) => board[index].length && !entry.hidden);
                    if (known.length > 1) score -= Math.max(0, Math.max(...known.map(entry => entry.low)) - Math.min(...known.map(entry => entry.low)) - view.clock.spread) * 4;
                }
                const reasons = [];
                const required = view.clock.required_plays?.[String(view.placed_count + 1)];
                if (required === segment) reasons.push(text(`这是全队第 ${view.placed_count + 1} 张，规则指定必须放在时段 ${segment + 1}。`, `This is the team's placement ${view.placed_count + 1}, which must go to segment ${segment + 1}.`));
                else if (remaining === 1 && !draws && view.clock.required_plays?.last === segment) reasons.push(text(`这是全队最后一张，必须放在时段 ${segment + 1}。`, `This is the team's final card and must go to segment ${segment + 1}.`));
                else if (rotation) reasons.push(text(`这里会让规则${rotation > 0 ? "顺" : "逆"}时针转一格，牌留在原位，要一起检查旋转后的六段。`, `This rotates the rules one segment ${rotation > 0 ? "clockwise" : "counterclockwise"}. Cards stay put, so recheck all six segments after the turn.`));
                else if (count != null && board[segment].length === count) reasons.push(text(`放完后这里正好 ${count} 张，先把有张数限制的位置补齐。`, `This brings the segment to its exact count of ${count}. Fill constrained spaces before they become hard to finish.`));
                else if (!view.board[segment].length) reasons.push(text("这里还空着，每段至少要有一张，先给空段留好牌。", "This segment is empty. Every segment needs a card, so cover the empty spaces."));
                else reasons.push(text(`这里的参考目标是 ${target}，这张牌比较接近计划。`, `The shared reference target here is ${target}, and this card is close to that plan.`));
                if (facts.hidden) reasons.push(text(`这里还有 ${facts.hidden} 张你不知道数值的牌，不能把参考估计当成真实总和。`, `${facts.hidden} card value${facts.hidden === 1 ? " here is" : "s here are"} hidden from you. The estimate is not the actual total.`));
                else if (view.clock.metric === "difference" && metric != null) reasons.push(text(`放完后两张相差 ${metric}，参考差值是 ${target}。`, `The two cards would differ by ${metric}, against a reference difference of ${target}.`));
                else if (view.clock.metric === "difference") reasons.push(text(`这里还需要第二张，参考差值是 ${target}，现在不能把这张牌的数字当差值。`, `This still needs a second card. The reference difference is ${target}, not the value of this single card.`));
                else reasons.push(text(`你能确认放完后的总和是 ${facts.low}，还要给后面的时段留出递增空间。`, `You can confirm a sum of ${facts.low} after placing. Leave room for later segments to stay in order.`));
                const faceUp = !view.clock.no_face_up && view.face_up_used < view.face_up_limit && remaining > 1
                    && (count != null && board[segment].length === count || view.clock.first_hand != null && !view.board[segment].length);
                if (conflicts > 0) reasons.splice(0, reasons.length, text("这仍是合法落点，但可见的牌色、张数或总和会与当前规则冲突，先比较其他选择。", "This is a legal placement, but its visible colours, count or sum conflict with the current rules. Compare the alternatives first."));
                options.push({ score, action: { type: "place", card_id: card.id, segment, face_up: faceUp }, title: `${card.color === "solar" ? "☀️" : "🌙"} ${card.value} → ${text("时段", "Segment")} ${segment + 1}`, reasons, faceUp, conflicts });
            }
        }
        return options.sort((first, second) => second.score - first.score || first.action.segment - second.action.segment || first.action.card_id.localeCompare(second.action.card_id));
    }

    function build(view, selection = {}, language = "zh") {
        const text = (zh, en) => language === "en" ? en : zh;
        const model = { status: "lobby", summary: "", items: [], notes: [] };
        const add = (title, reason, action = null) => model.items.push({ title, reasons: [reason], action });
        if (!view) {
            model.summary = text("还没开局，先在 Room Control 准备并开始。", "The game has not started. Ready up and start in Room Control.");
            return model;
        }
        const own = view.players.find(player => player.player_id === view.you);
        const legal = new Set(view.legal_actions);
        if (!own) {
            model.status = "spectator";
            model.summary = text("你正在旁观，没有需要提交的操作。", "You are watching. There is no move for you to submit.");
            model.notes.push(text("可以看公开牌和钟盘条件，不会显示其他人的暗牌。", "Follow the public cards and clock conditions. Other players' hidden values stay hidden."));
            return model;
        }
        if (view.game_over) {
            model.status = "over";
            model.summary = view.journey_complete ? text("这条路线已全部通过。", "Every clock on this route is cleared.") : text("旅程已经结束。", "The journey has ended.");
            model.notes.push(text(`共通过 ${view.completed.length}/${view.itinerary.length} 关，看看哪些关卡还没完成。`, `${view.completed.length}/${view.itinerary.length} clocks cleared. Review any clocks left unfinished.`));
            return model;
        }
        if (view.phase === "setup") {
            model.status = "setup";
            model.summary = text("先选一只钟盘，之后才会讨论和看牌。", "Choose a clock before discussing or looking at cards.");
            const first = view.catalog.find(clock => clock.id === "awakening_1") || view.catalog[0];
            if (first && legal.has("select_clock")) add(text("第一次玩，先选 1.1 入门关", "Start with clock 1.1 if you are new"), text("入门关没有总和上限，先练习六段按大小排列。", "The introductory clock has no sum cap, so you can focus on ordering all six segments."), { type: "select_clock", clock_id: first.id });
            return model;
        }
        if (view.result) {
            model.status = "review";
            const failed = view.result.segments.filter(segment => !segment.passed);
            model.summary = view.result.success ? text("这一关通过了，先看揭牌再继续。", "This clock passed. Review the reveal before continuing.") : text(`时段 ${failed.map(segment => segment.index + 1).join("、")} 没通过，先看这些位置。`, `Segments ${failed.map(segment => segment.index + 1).join(", ")} failed. Review these first.`);
            if (failed.length) {
                const segment = failed[0];
                const previous = view.result.segments[(segment.index + 5) % 6];
                const start = view.result.hand_segment;
                const metric = view.clock.metric === "difference" ? text("差值", "difference") : text("总和", "sum");
                const reason = segment.index !== start && segment.value < previous.value
                    ? text(`这里的${metric}是 ${segment.value}，比前一段的 ${previous.value} 小，次序断在这里。`, `Its ${metric} is ${segment.value}, below the previous segment's ${previous.value}. The order breaks here.`)
                    : text(`这里总和是 ${segment.sum}，展开牌堆旁的红色条件，检查牌色、张数和区间。`, `Its sum is ${segment.sum}. Check the red conditions beside its cards for colours, count and range.`);
                add(text(`先复盘时段 ${segment.index + 1}`, `Review segment ${segment.index + 1} first`), reason);
            }
            if (!legal.has("next_round")) {
                const waiting = view.players.filter(player => !player.next_ready).map(player => player.name).join(text("、", ", "));
                model.notes.push(text(`你已确认，等 ${waiting || "其他玩家"}。`, `You have confirmed. Waiting for ${waiting || "the other players"}.`));
                return model;
            }
            const choices = { retry: text("重试本关", "Retry this clock"), advance: text("进入下一关", "Advance to the next clock"), skip: text("跳过到遗憾封套", "Skip to Regrets"), finish: text("结束旅程", "End the journey"), select_clock: text("切换到提议的钟盘", "Switch to the proposed clock") };
            if (!view.result.success && view.next_choice === "retry") add(text("可以先保留重试", "Consider keeping Retry"), view.clock.no_face_up
                ? text("重新发牌再试，不过本关禁止明牌，重试也不能明置。", "Try a fresh deal, but this clock forbids face-up cards even on retries.")
                : text(`重试可保留额外 ${view.bonus} 次明牌，跳过或通关会清空奖励。`, `Retry keeps ${view.bonus} extra face-up allowance${view.bonus === 1 ? "" : "s"}. Skipping or passing resets that bonus.`));
            add(text("看完后再按 Next Round", "Press Next Round after reviewing"), text(`当前打算${choices[view.next_choice] || "继续"}，要全员确认才执行，修改继续方式会清空确认。`, `The current plan is: ${choices[view.next_choice] || "continue"}. It needs everyone's confirmation, and changing it clears existing confirmations.`), { type: "next_round" });
            return model;
        }
        if (view.phase === "discussion") {
            model.status = "discussion";
            if (!legal.has("ready")) {
                model.summary = text("你已看牌，现在保持静默，等大家准备好。", "You have looked. Stay silent and wait for everyone to be ready.");
                model.notes.push(text("不要再交流手牌数字或修改计划，全员 Ready 后才可以放牌。", "Do not discuss card values or revise the plan. Placement starts after everyone is Ready."));
                return model;
            }
            model.summary = text("先按公开条件讨论，再决定 Ready。", "Discuss the public conditions before pressing Ready.");
            const constrained = view.clock.segments.map((rule, index) => rule.count != null || rule.colors ? index + 1 : null).filter(segment => segment !== null);
            add(constrained.length ? text(`先安排时段 ${constrained.join("、")}`, `Plan segments ${constrained.join(", ")} first`) : text("先约好从小到大的目标", "Agree on targets from small to large"), constrained.length
                ? text("这些位置限制张数或颜色，先留出合适的牌，再分配其他位置。", "These spaces constrain counts or colours. Reserve suitable cards before filling flexible spaces.")
                : text("每段都要有牌，起点后不能变小，公共目标可以记录大致计划。", "Every segment needs cards and values must not decrease from the start. Shared targets can record a rough plan."));
            if (view.clock.no_face_up) model.notes.push(text("本关不能明置，计划不能依赖公开牌值。", "This clock allows no face-up cards, so do not rely on revealing values."));
            add(text("讨论完再按 Ready", "Press Ready once the discussion is finished"), text("Ready 会让你看到自己的牌，之后不能继续讨论，公共计划也会锁定。", "Ready reveals your hand to you. You must then stop discussing, and the shared plan locks."), { type: "ready" });
            return model;
        }
        if (!legal.has("place") || !own.ready) {
            model.status = "waiting";
            const active = view.players.find(player => player.player_id === view.current_turn);
            model.summary = text(`等 ${active?.name || "队友"} 出牌，暂时不能放牌。`, `Wait for ${active?.name || "your teammate"} to play. You cannot place a card yet.`);
            model.notes.push(text("可以先看空段、公开牌色和剩余明牌额度，不要交流自己的数字。", "Check empty segments, public colours and the remaining face-up allowance without discussing your numbers."));
            return model;
        }
        model.status = "placement";
        model.summary = view.current_turn == null ? text("现在谁都可以先出，下面先列较合适的落点。", "Anyone may play first. Consider these placements first.") : text("轮到你了，先处理限制多的位置。", "Your turn. Handle the more constrained spaces first.");
        const options = placementOptions(view, own, selection, text);
        const chosen = [];
        for (const option of options) {
            if (chosen.some(other => other.action.segment === option.action.segment)) continue;
            chosen.push(option);
            if (chosen.length === 3) break;
        }
        for (const option of chosen) {
            const mode = option.faceUp ? text("可以明置(👁)", "Consider face up (👁)") : text("优先暗置(🔒)", "Prefer face down (🔒)");
            model.items.push({ ...option, title: `${option.title} · ${mode}` });
        }
        if (!chosen.length) add(text("先检查可选手牌和时段", "Check the selectable cards and segments"), text("当前没有可列出的组合，以服务器允许的亮色位置为准。", "There is no combination to list right now. Follow the selectable cards and segments allowed by the server."));
        if (chosen.some(option => option.faceUp)) model.notes.push(text("明置能给队友一个明确数字，但会花掉一次共享额度。", "Face up gives teammates a definite number but spends one shared allowance."));
        if (view.clock.spread != null) model.notes.push(text(`全盘最高与最低总和最多相差 ${view.clock.spread}，尽量别让某一段过高。`, `The highest and lowest sums may differ by at most ${view.clock.spread}. Avoid making one segment much larger.`));
        if (view.clock.segments.some(rule => rule.boundary)) model.notes.push(text("标记边界还要满足相等或最小差距，别只看公共目标。", "Marked boundaries also require equal sums or a minimum gap. Shared targets alone are not enough."));
        if (view.clock.first_hand != null) model.notes.push(text(`首牌还要从时段 ${view.clock.first_hand + 1} 另排一次大小，不是总和排好就行。`, `The first cards must also stay in order from segment ${view.clock.first_hand + 1}. Ordered sums alone are not enough.`));
        if (view.clock.segments.some(rule => rule.rotate)) model.notes.push(text("旋转只检查这一步后的规则，没有推演后续旋转。", "Rotation advice checks the rules after this move, not later rotations."));
        if (view.clock.segments.some(rule => rule.draw) && view.deck_count) model.notes.push(text("补入的牌值仍然未知，别把它当成确定能补上的点数。", "Replacement values are still unknown. Do not count on drawing a particular number."));
        if (view.second_hand != null) model.notes.push(text(`秒针当前禁放 ${view.second_hand + 1}、${(view.second_hand + 3) % 6 + 1} 段，出牌后前进一段。`, `The second hand blocks segments ${view.second_hand + 1} and ${(view.second_hand + 3) % 6 + 1} and advances after placement.`));
        model.notes.push(text("建议只看你能看到的牌和公共计划，不保证通关。", "Advice uses only your visible cards and the shared plan. It does not guarantee a pass."));
        return model;
    }

    const api = Object.freeze({ build });
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.takeTimeHints = api;
})(typeof window !== "undefined" ? window : globalThis);
