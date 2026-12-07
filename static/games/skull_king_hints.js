(() => {
    "use strict";
    const suits = {
        green: ["鹦鹉", "Parrot", "🦜"], yellow: ["宝箱", "Treasure", "💰"],
        purple: ["地图", "Map", "🗺️"], black: ["海盗旗", "Trump", "🏴‍☠️"],
    };
    const specials = {
        escape: ["逃跑", "Escape", "🏳️"], pirate: ["海盗", "Pirate", "⚔️"],
        mermaid: ["美人鱼", "Mermaid", "🧜"], tigress: ["虎女", "Tigress", "🐯"],
        skull_king: ["骷髅王", "Skull King", "💀"],
    };

    function effectiveKind(play) {
        return play.card.kind === "tigress" ? play.mode || "escape" : play.card.kind;
    }
    function resolve(trick) {
        const kinds = trick.map(effectiveKind);
        let winner = 0;
        if (kinds.includes("skull_king")) winner = kinds.includes("mermaid") ? kinds.indexOf("mermaid") : kinds.indexOf("skull_king");
        else if (kinds.includes("pirate")) winner = kinds.indexOf("pirate");
        else if (kinds.includes("mermaid")) winner = kinds.indexOf("mermaid");
        else {
            const lead = trick.find(play => effectiveKind(play) !== "escape")?.card.suit;
            const trumps = trick.filter(play => play.card.kind === "number" && play.card.suit === "black");
            const candidates = trumps.length ? trumps : trick.filter(play => play.card.kind === "number" && play.card.suit === lead);
            if (candidates.length) {
                const best = candidates.reduce((first, second) => first.card.rank >= second.card.rank ? first : second);
                winner = trick.indexOf(best);
            }
        }
        let bonus = trick.reduce((total, play) => total + (play.card.rank === 14 ? play.card.suit === "black" ? 20 : 10 : 0), 0);
        const capture = {pirate: ["mermaid", 20], skull_king: ["pirate", 30], mermaid: ["skull_king", 40]}[kinds[winner]];
        if (capture) bonus += kinds.filter(kind => kind === capture[0]).length * capture[1];
        return {winner_id: trick[winner].player_id, bonus};
    }
    function strength(card, mode) {
        const kind = card.kind === "tigress" ? mode : card.kind;
        return kind === "number" ? card.rank / 14 + (card.suit === "black" ? 1 : 0) :
            {escape: 0, mermaid: 2.5, pirate: 3.2, skull_king: 3.8}[kind];
    }
    function estimateBid(hand, opponents) {
        return hand.reduce((total, card) => {
            if (card.kind !== "number") return total + {escape: 0, mermaid: .48, pirate: .72, tigress: .70, skull_king: .90}[card.kind];
            const high = card.rank / 14;
            return total + (card.suit === "black" ? .15 + .7 * high ** 2 : high ** (2 + opponents / 2) / Math.max(1.4, opponents));
        }, 0);
    }

    window.getSkullKingHints = (view, language = "zh") => {
        const choose = (zh, en) => language === "en" ? en : zh;
        const label = key => {
            const info = suits[key] || specials[key];
            return `${info[language === "en" ? 1 : 0]} (${info[2]})`;
        };
        const cardLabel = (card, mode) => `${label(card.suit || card.kind)}${card.rank ? ` ${card.rank}` : ""}${mode ? ` → ${label(mode)}` : ""}`;
        const model = {
            summary: "", items: [], notes: [choose(
                "建议仅使用你的手牌与公开牌面，不读取其他人的暗牌或秘密叫墩。这是启发式建议，不保证结果，也不会替你操作。",
                "Advice uses only your hand and public information, never opponents’ hidden cards or secret bids. It is a heuristic, not a guaranteed result, and never plays for you."
            )],
        };
        const add = (title, reasons, action = null) => model.items.push({priority: model.items.length + 1, title, reasons, action});
        if (!view) {
            model.summary = choose("尚未开局，当前没有叫墩或出牌行动。", "The voyage has not started. No bids or card plays are available yet.");
            add(choose("先在 Room Control 完成准备", "Get ready in Room Control"), [choose("等待房主开始后，先查看自己的手牌再叫墩。", "Once the host starts, inspect your hand before choosing a bid.")]);
            return model;
        }
        const me = view.players.find(player => player.player_id === view.you);
        const name = playerId => view.ghost?.player_id === playerId ? "Graybeard (👻)" : view.players.find(player => player.player_id === playerId)?.name || "—";
        const actions = view.legal_actions || [];
        const ready = view.ready || [];
        if (view.game_over || view.phase === "game_over") {
            model.summary = choose("航程结束，所有行动均已完成。", "The voyage is over. No further game actions are available.");
            const rounds = (view.score_history || []).flatMap(round => round.players.filter(player => player.player_id === view.you));
            add(choose("复盘最终得分", "Review the final standings"), [me ? choose(
                `你的总分为 ${me.total_score}，其中基础分 ${rounds.reduce((total, row) => total + row.base, 0)}、奖励分 ${rounds.reduce((total, row) => total + row.bonus, 0)}。展开 Score history 可比较每轮叫墩。`,
                `Your total is ${me.total_score}: base ${rounds.reduce((total, row) => total + row.base, 0)} and bonus ${rounds.reduce((total, row) => total + row.bonus, 0)}. Open Score history to compare bids across rounds.`
            ) : choose("查看最终名次和 Score history，无需替任何玩家确认。", "Inspect the final standings and Score history without confirming for any player.")]);
            return model;
        }
        if (!me) {
            model.summary = choose("你正在旁观，没有可以提交的游戏行动。", "You are spectating and cannot submit game actions.");
            add(choose("观察公开局势", "Follow the public table"), [view.phase === "bidding" ? choose(
                "当前正在秘密叫墩，只能查看谁已锁定，不能推断其具体叫墩或手牌。",
                "Bids are still secret. You can see who has locked in, but not their bids or hands."
            ) : choose("比较牌桌上的出牌、每人的已赢／叫墩以及总分。", "Compare the played cards, each player’s won / bid target, and total scores.")]);
            return model;
        }
        const reviewAction = {trick_review: "next_trick", round_review: "next_round", final_review: "confirm_results"}[view.phase];
        if (reviewAction) {
            const button = {next_trick: "Next Trick", next_round: "Next Round", confirm_results: "Confirm Results"}[reviewAction];
            model.summary = choose(`结算暂停中，${ready.length} / ${view.players.length} 人已确认。`, `Review is paused: ${ready.length} / ${view.players.length} players are ready.`);
            const row = view.round_summary?.players.find(player => player.player_id === view.you);
            const reason = view.phase === "trick_review" ? choose(
                `${name(view.trick_result?.winner_id)} 赢下本墩。奖励 (✨) 仍需在本轮准确叫墩后才能兑现。`,
                `${name(view.trick_result?.winner_id)} took the trick. Bonus (✨) points still depend on an exact bid this round.`
            ) : view.phase === "final_review" ? choose(
                `先核对全部轮次的基础分、奖励分与总分 ${me.total_score}，而不只是最后一轮。`,
                `Check base points, bonuses and your total of ${me.total_score} across the entire voyage, not only the final round.`
            ) : row ? choose(
                `本轮赢 ${row.won} / 叫 ${row.bid}，${row.exact ? "准确" : "未中"}，基础分 ${row.base} + 奖励 ${row.bonus} = ${row.round_score}${!row.exact && row.bonus_available ? `，${row.bonus_available} 奖励未兑现` : ""}。`,
                `Won ${row.won} / bid ${row.bid}: ${row.exact ? "exact" : "missed"}. Base ${row.base} + bonus ${row.bonus} = ${row.round_score}${!row.exact && row.bonus_available ? `; ${row.bonus_available} bonus was lost` : ""}.`
            ) : choose("先检查本轮得分明细。", "Check the round score breakdown first.");
            add(ready.includes(view.you) ? choose("已确认，等待其他人", "Already ready: wait for the crew") : choose(`核对结果后点 ${button}`, `Review the result, then press ${button}`), [reason, choose(
                "所有玩家确认后才继续，断线真人不会被自动确认。",
                "Play continues only after everyone confirms. Disconnected humans are not confirmed automatically."
            )], actions.includes(reviewAction) ? {type: reviewAction} : null);
            return model;
        }
        if (view.phase === "bidding") {
            if (!actions.includes("bid") || me.bid_locked) {
                model.summary = choose(`你的叫墩 (🎯) ${me.bid ?? "—"} 已锁定，等待其他人。`, `Your bid (🎯) of ${me.bid ?? "—"} is locked. Wait for the crew.`);
                add(choose("等待叫墩公开，再决定如何出牌", "Wait for the bids before planning your play"), [choose("锁定后不能修改，其他人的具体叫墩尚未公开。", "A locked bid cannot be changed, and other players’ exact bids are still hidden.")]);
                return model;
            }
            const opponents = view.players.length - 1 + Number(Boolean(view.ghost));
            const estimate = estimateBid(view.hand, opponents);
            const best = Math.min(view.cards_dealt, Math.max(0, Math.round(estimate)));
            model.summary = choose(`先叫墩：手中 ${view.hand.length} 张牌，对手席位 ${opponents} 个。优先准确，不是尽量叫高。`, `Bid first: ${view.hand.length} cards against ${opponents} other seats. Accuracy matters more than a high bid.`);
            const trumps = view.hand.filter(card => card.suit === "black").length;
            const characters = view.hand.filter(card => card.kind !== "number" && card.kind !== "escape").length;
            [best, best - 1, best + 1].filter(bid => bid >= 0 && bid <= view.cards_dealt).forEach(bid => add(
                choose(`叫墩 (🎯) ${bid}${bid === best ? " · 优先考虑" : " · 备选"}`, `Bid (🎯) ${bid}${bid === best ? " · first choice" : " · alternative"}`),
                [choose(
                    `按牌力粗估约 ${estimate.toFixed(1)} 墩。手中有海盗旗 (🏴‍☠️) ${trumps} 张、可争墩的角色牌 ${characters} 张，已计入人数对普通高牌的影响。`,
                    `A rough hand estimate is ${estimate.toFixed(1)} tricks: ${trumps} Trump (🏴‍☠️) cards and ${characters} trick-taking characters. Ordinary high cards are discounted at larger tables.`
                ), choose(
                    bid === 0 ? `零叫成功得 ${view.cards_dealt * 10} 分，但只要误赢一墩就扣 ${view.cards_dealt * 10} 分。没有可靠控制时不要把低牌当成必输。` : `准确得到 ${bid * 20} 基础分；偏差每墩扣 10 分。${bid < best ? "这是偏保守的备选，但强牌可能难以全部避让。" : bid > best ? "这比当前估计更激进，需要更多牌赢墩。" : "用最接近估计的整数作为起点。"}`,
                    bid === 0 ? `A successful zero bid pays ${view.cards_dealt * 10}, but even one accidental trick costs ${view.cards_dealt * 10}. Low cards do not guarantee a loss.` : `An exact bid pays ${bid * 20} base points; each trick of error costs ten. ${bid < best ? "This lower alternative is more conservative, but strong cards can be hard to shed." : bid > best ? "This is more ambitious than the estimate and needs more winners." : "Start with the nearest whole-number estimate."}`
                )], {type: "bid", bid}
            ));
            model.notes.push(choose("在手牌区选择叫墩，再按 Confirm Bid 锁定；Hint 不会替你锁定。", "Choose the bid beside your hand, then press Confirm Bid. Hint never locks it for you."));
            return model;
        }
        const need = me.bid - me.won;
        const targetReason = need > 0 ? choose(
            `你还缺 ${need} 墩，手中剩 ${view.hand.length} 张牌。${need > view.hand.length ? "准确已不可达，尽量赢墩以缩小偏差。" : need === view.hand.length ? "必须争取每一墩才能准确。" : "优先拿到需要的墩，再保留可避让的牌。"}`,
            `You still need ${need} tricks with ${view.hand.length} cards left. ${need > view.hand.length ? "An exact bid is out of reach; take tricks to reduce the error." : need === view.hand.length ? "Every remaining trick is needed for an exact bid." : "Take the tricks you need while keeping ways to duck later."}`
        ) : need === 0 ? choose(
            `你已达到叫墩 ${me.bid}，优先避让，多赢会破坏准确叫墩${me.bonus ? `和待兑现的 ${me.bonus} 奖励分` : ""}。`,
            `You have reached your bid of ${me.bid}. Prefer ducking: another win breaks the exact bid${me.bonus ? ` and forfeits ${me.bonus} pending bonus points` : ""}.`
        ) : choose(
            `你已多赢 ${-need} 墩，无法恢复准确。${me.bid === 0 ? `零叫罚分已固定为 ${view.cards_dealt * 10}，后续少赢也不能挽回。` : "继续避让可避免扩大每墩 10 分的偏差罚分。"}`,
            `You are ${-need} tricks over your bid and cannot recover an exact result. ${me.bid === 0 ? `The zero-bid penalty is fixed at ${view.cards_dealt * 10}; ducking later cannot undo it.` : "Ducking avoids increasing the ten-point penalty per extra trick."}`
        );
        if (view.phase !== "playing" || view.current_turn !== view.you || !actions.includes("play")) {
            model.summary = choose(`${name(view.current_turn)} 正在行动，你现在不能出牌。`, `${name(view.current_turn)} is acting. You cannot play a card yet.`);
            add(choose("等待轮到自己，观察公开牌面", "Wait for your turn and watch the table"), [targetReason, choose("后续出牌会改变领先者与跟色限制，等轮到你时再重新查看 Hint。", "Later cards can change the leader and suit restriction. Recheck Hint when your turn arrives.")]);
            return model;
        }
        const after = Math.max(0, (view.trick_order.length || view.players.length + Number(Boolean(view.ghost))) - view.trick.length - 1);
        const legal = new Set(view.legal_card_ids);
        const options = [];
        view.hand.filter(card => legal.has(card.id)).forEach(card => {
            (card.kind === "tigress" ? ["escape", "pirate"] : [null]).forEach(mode => {
                const trick = [...view.trick, {player_id: view.you, card, ...(mode ? {mode} : {})}];
                const result = resolve(trick);
                const winning = result.winner_id === view.you;
                const power = strength(card, mode);
                let utility;
                if (!view.trick.length) utility = need > 0 ? power : -power;
                else if (need > 0) utility = winning ? 70 + (need >= view.hand.length ? power * 4 : -power * 6) : -10 - power * 3;
                else utility = winning ? -60 - power * 4 : 70 + power * 3;
                if (need > 0 && need <= view.hand.length && winning) utility += result.bonus * .1;
                options.push({card, mode, result, winning, utility});
            });
        });
        options.sort((first, second) => second.utility - first.utility || first.card.id.localeCompare(second.card.id) || String(first.mode).localeCompare(String(second.mode)));
        model.summary = choose(`轮到你：已赢 ${me.won} / 叫 ${me.bid}。${need > 0 ? `还需 ${need} 墩` : need === 0 ? "当前目标是避让" : "已超出目标"}，下列仅列合法选择。`, `Your turn: won ${me.won} / bid ${me.bid}. ${need > 0 ? `You need ${need} more tricks` : need === 0 ? "Aim to duck" : "You are already over target"}. Only legal choices appear below.`);
        options.slice(0, 3).forEach(option => {
            const {card, mode, result, winning} = option;
            const reasons = [targetReason];
            reasons.push(!view.trick.length ? choose(
                need > 0 ? "你是首家，优先尝试较强牌争取主动，但首出并不保证赢墩。" : "你是首家，优先选择较弱牌避让，但其他人仍可能出更弱的牌。",
                need > 0 ? "You lead. A stronger card seeks control, but leading never guarantees the trick." : "You lead. A weaker card aims to duck, but others may still play weaker cards."
            ) : choose(
                `${winning ? "按当前牌面，这张牌会领先" : `按当前牌面，这张牌落后于 ${name(result.winner_id)}`}。${after ? `还有 ${after} 位未出牌，结果仍可能改变。` : "你是最后出牌者，本墩已无后续回应。"}`,
                `${winning ? "This card leads the current table" : `This card currently loses to ${name(result.winner_id)}`}. ${after ? `${after} seats still have to play, so the result can change.` : "You play last; nobody can respond in this trick."}`
            ));
            if (view.trick.length) reasons.push(choose(
                need > 0 ? winning ? need >= view.hand.length ? "每一墩都重要，优先用较强牌维持当前优势。" : "优先用较小的可领先牌争取本墩，把更强牌留给后续。" : "目前无法领先时，优先付出较弱牌，保留后续争墩资源。" : winning ? "此牌目前会赢墩，是避让选择不足时的较低优先级方案。" : "优先趁它仍落后时卸掉较强牌，减少之后被迫多赢的风险。",
                need > 0 ? winning ? need >= view.hand.length ? "Every trick matters, so a stronger card takes priority to maintain control." : "Prefer a smaller current winner to preserve stronger cards for later." : "When you cannot take the lead, spend a weaker card and save strength for later tricks." : winning ? "This card currently wins, so it ranks below available ducking choices." : "Shed a stronger card while it still loses to reduce the risk of forced wins later."
            ));
            if (card.kind === "tigress") reasons.push(choose(`虎女 (🐯) 必须声明为${label(mode)}，不能只选牌而省略身份。`, `Declare the Tigress (🐯) as ${label(mode)} when playing her.`));
            const kind = mode || card.kind;
            const kinds = [...view.trick.map(effectiveKind), kind];
            if (kind === "escape") reasons.push(choose("逃跑 (🏳️) 通常输，但若全墩都是逃跑，首张逃跑仍会赢墩。", "Escape (🏳️) usually loses, but the first escape wins an all-escape trick."));
            if (kind === "mermaid" && kinds.includes("skull_king")) reasons.push(choose("美人鱼 (🧜) 遇到骷髅王 (💀) 时反胜，即使同墩还有海盗 (⚔️)；相同美人鱼先出者胜。", "Mermaid (🧜) beats the Skull King (💀), even with a Pirate (⚔️) present. An earlier Mermaid still wins a tie."));
            if (kind === "skull_king" && kinds.includes("mermaid")) reasons.push(choose("当前已有美人鱼 (🧜)，骷髅王 (💀) 会被反杀，不能当作最大牌。", "A Mermaid (🧜) is already present and beats the Skull King (💀); he is not the highest card here."));
            if (winning && result.bonus) reasons.push(choose(`目前本墩含 ${result.bonus} 奖励 (✨)，只有最终叫墩准确才兑现，不要为奖励多赢。`, `This trick currently carries ${result.bonus} bonus (✨) points, payable only with an exact bid. Do not overtake your target for a bonus.`));
            add(choose(`打出 ${cardLabel(card, mode)}`, `Play ${cardLabel(card, mode)}`), reasons, {type: "play", card_id: card.id, ...(mode ? {mode} : {})});
        });
        if (!options.length) add(choose("等待合法行动更新", "Wait for legal actions to refresh"), [choose("当前没有服务端允许打出的手牌，请等待状态同步，不要提交旧选择。", "No card is currently permitted by the server. Wait for a fresh state rather than submitting an old choice.")]);
        if (view.led_suit) model.notes.push(choose(`首引是${label(view.led_suit)}。数字牌须按跟色规则出牌，特殊牌仍可随时出；上方已排除不能出的牌。`, `The lead is ${label(view.led_suit)}. Numbered cards must obey follow-suit rules; specials remain available. Illegal cards are excluded above.`));
        const later = view.trick_order.slice(view.trick_order.indexOf(view.you) + 1);
        const chasing = view.players.filter(player => later.includes(player.player_id) && player.bid > player.won);
        if (chasing.length) model.notes.push(choose(`后续席位中 ${chasing.map(player => `${player.name} 还缺 ${player.bid - player.won} 墩`).join("、")}，可能继续争墩，但无法知道他们持有什么牌。`, `Later seats still need tricks: ${chasing.map(player => `${player.name} needs ${player.bid - player.won}`).join(", ")}. They may contest the trick, but their cards are unknown.`));
        return model;
    };
})();
