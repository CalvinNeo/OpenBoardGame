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
                "建议只用你的手牌和公开牌面，不保证结果，也不会替你操作。",
                "Advice uses only your hand and the public table. It is not a guaranteed result and never plays for you."
            )],
        };
        const add = (title, reasons, action = null) => model.items.push({priority: model.items.length + 1, title, reasons, action});
        if (!view) {
            model.summary = choose("尚未开局，现在没有叫墩或出牌。", "The voyage has not started. There is nothing to bid or play yet.");
            add(choose("先在 Room Control 准备开局", "Get ready in Room Control"), [choose("开局后先看手牌再叫墩。", "Look at your hand before you bid.")]);
            return model;
        }
        const me = view.players.find(player => player.player_id === view.you);
        const name = playerId => view.ghost?.player_id === playerId ? "Graybeard (👻)" : view.players.find(player => player.player_id === playerId)?.name || "—";
        const actions = view.legal_actions || [];
        const ready = view.ready || [];
        if (view.game_over || view.phase === "game_over") {
            model.summary = choose("航程结束。", "The voyage is over.");
            const rounds = (view.score_history || []).flatMap(round => round.players.filter(player => player.player_id === view.you));
            add(choose("复盘最终得分", "Review the final standings"), [me ? choose(
                `你的总分 ${me.total_score}：基础分 ${rounds.reduce((total, row) => total + row.base, 0)}，奖励分 ${rounds.reduce((total, row) => total + row.bonus, 0)}。`,
                `Your total is ${me.total_score}: base ${rounds.reduce((total, row) => total + row.base, 0)} and bonus ${rounds.reduce((total, row) => total + row.bonus, 0)}.`
            ) : choose("查看最终名次和 Score history。", "Check the final standings and Score history.")]);
            return model;
        }
        if (!me) {
            model.summary = choose("你正在旁观，不能提交行动。", "You are spectating and cannot act.");
            add(choose("观察公开局势", "Follow the public table"), [view.phase === "bidding" ? choose(
                "叫墩还是秘密的，只能看谁已锁定。",
                "Bids are still secret; you can only see who has locked in."
            ) : choose("比较出牌、每人的已赢／叫墩和总分。", "Compare the played cards, each player’s won / bid and total score.")]);
            return model;
        }
        const reviewAction = {trick_review: "next_trick", round_review: "next_round", final_review: "confirm_results"}[view.phase];
        if (reviewAction) {
            const button = {next_trick: "Next Trick", next_round: "Next Round", confirm_results: "Confirm Results"}[reviewAction];
            model.summary = choose(`结算暂停中，${ready.length} / ${view.players.length} 人已确认。`, `Review is paused: ${ready.length} / ${view.players.length} players are ready.`);
            const row = view.round_summary?.players.find(player => player.player_id === view.you);
            const reason = view.phase === "trick_review" ? choose(
                `${name(view.trick_result?.winner_id)} 赢下本墩，奖励 (✨) 要叫准才能兑现。`,
                `${name(view.trick_result?.winner_id)} took the trick. Bonus (✨) points still need an exact bid.`
            ) : view.phase === "final_review" ? choose(
                `核对全部轮次的基础分、奖励分和总分 ${me.total_score}。`,
                `Check base points, bonuses and your total of ${me.total_score} across the voyage.`
            ) : row ? choose(
                `本轮赢 ${row.won} / 叫 ${row.bid}，${row.exact ? "准确" : "未中"}：${row.base} + ${row.bonus} = ${row.round_score}。`,
                `Won ${row.won} / bid ${row.bid}: ${row.exact ? "exact" : "missed"}. Base ${row.base} + bonus ${row.bonus} = ${row.round_score}.`
            ) : choose("先看本轮得分明细。", "Check the round score breakdown first.");
            add(ready.includes(view.you) ? choose("已确认，等其他人", "Already ready: wait for the crew") : choose(`核对结果后点 ${button}`, `Review the result, then press ${button}`), [reason, choose(
                "所有人确认后才继续。",
                "Play continues only after everyone confirms."
            )], actions.includes(reviewAction) ? {type: reviewAction} : null);
            return model;
        }
        if (view.phase === "bidding") {
            if (!actions.includes("bid") || me.bid_locked) {
                model.summary = choose(`你的叫墩 (🎯) ${me.bid ?? "—"} 已锁定，等其他人。`, `Your bid (🎯) of ${me.bid ?? "—"} is locked. Wait for the crew.`);
                add(choose("等叫墩公开再计划出牌", "Wait for the bids before planning your play"), [choose("锁定后不能改，其他人的叫墩还没公开。", "A locked bid cannot change, and the others’ bids are still hidden.")]);
                return model;
            }
            const opponents = view.players.length - 1 + Number(Boolean(view.ghost));
            const estimate = estimateBid(view.hand, opponents);
            const best = Math.min(view.cards_dealt, Math.max(0, Math.round(estimate)));
            model.summary = choose(`先叫墩：${view.hand.length} 张牌，${opponents} 个对手席位。叫准比叫高重要。`, `Bid first: ${view.hand.length} card${view.hand.length === 1 ? "" : "s"}, ${opponents} other seats. Being exact matters more than bidding high.`);
            const trumps = view.hand.filter(card => card.suit === "black").length;
            const characters = view.hand.filter(card => card.kind !== "number" && card.kind !== "escape").length;
            [best, best - 1, best + 1].filter(bid => bid >= 0 && bid <= view.cards_dealt).forEach(bid => add(
                choose(`叫墩 (🎯) ${bid}`, `Bid (🎯) ${bid}`),
                [choose(
                    `这手牌大约能赢 ${estimate.toFixed(1)} 墩：海盗旗 (🏴‍☠️) ${trumps} 张，能争墩的角色牌 ${characters} 张。`,
                    `This hand should win about ${estimate.toFixed(1)} tricks: ${trumps} Trump (🏴‍☠️) cards and ${characters} trick-taking characters.`
                ), choose(
                    bid === 0 ? `叫 0 成功得 ${view.cards_dealt * 10} 分，误赢一墩就扣 ${view.cards_dealt * 10} 分。` : `叫准得 ${bid * 20} 分，每差一墩扣 10 分${bid < best ? "；这手牌偏保守，强牌可能躲不掉。" : bid > best ? "；这比手牌更激进，要多赢几墩。" : "。"}`,
                    bid === 0 ? `A zero bid pays ${view.cards_dealt * 10} if you win nothing and costs ${view.cards_dealt * 10} if you take a trick.` : `An exact bid pays ${bid * 20}, and each trick of error costs 10${bid < best ? "; this is the safer side, but strong cards can be hard to shed." : bid > best ? "; this is the bolder side and needs more winners." : "."}`
                )], {type: "bid", bid}
            ));
            model.notes.push(choose("选好叫墩后点 Confirm Bid 锁定，Hint 不会替你锁定。", "Pick your bid, then press Confirm Bid. Hint never locks it for you."));
            return model;
        }
        const need = me.bid - me.won;
        const target = need > 0 ? choose(
            need > view.hand.length ? "准确已不可达，尽量多赢。" : need === view.hand.length ? "每一墩都要拿。" : "拿够之后就要避让。",
            need > view.hand.length ? "An exact bid is out of reach, so take tricks to cut the error." : need === view.hand.length ? "Every remaining trick is needed." : "Take what you need, then duck."
        ) : need === 0 ? choose(
            `多赢会破坏准确叫墩${me.bonus ? `并丢掉 ${me.bonus} 奖励分` : ""}。`,
            `Another win breaks the exact bid${me.bonus ? ` and forfeits ${me.bonus} pending bonus points` : ""}.`
        ) : choose(
            me.bid === 0 ? `零叫罚分固定为 ${view.cards_dealt * 10}，少赢也挽回不了。` : "继续避让以免再丢分。",
            me.bid === 0 ? `The zero-bid penalty is fixed at ${view.cards_dealt * 10}, so ducking cannot undo it.` : "Keep ducking to avoid more penalty."
        );
        if (view.phase !== "playing" || view.current_turn !== view.you || !actions.includes("play")) {
            model.summary = choose(`${name(view.current_turn)} 正在行动。${target}`, `${name(view.current_turn)} is acting. ${target}`);
            add(choose("等轮到自己，先看公开牌面", "Wait for your turn and watch the table"), [choose("等轮到你再看 Hint。", "Recheck Hint when your turn comes.")]);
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
        model.summary = choose(`轮到你：已赢 ${me.won} / 叫 ${me.bid}。${need > 0 ? `还需 ${need} 墩` : need === 0 ? "当前目标是避让" : "已超出目标"}。${target}`, `Your turn: won ${me.won} / bid ${me.bid}. ${need > 0 ? `You need ${need} more tricks` : need === 0 ? "Aim to duck" : "You are already over target"}. ${target}`);
        options.slice(0, 3).forEach(option => {
            const {card, mode, result, winning} = option;
            const reasons = [];
            reasons.push(!view.trick.length ? choose(
                need > 0 ? "你是首家，用强牌争取主动。" : "你是首家，用弱牌避让。",
                need > 0 ? "You lead, so a stronger card seeks control." : "You lead, so a weaker card aims to duck."
            ) : choose(
                `${winning ? "按当前牌面，这张牌会领先" : `按当前牌面，这张牌落后于 ${name(result.winner_id)}`}。${after ? `还有 ${after} 位没出牌。` : "你是最后一个，本墩没人再回应。"}`,
                `${winning ? "This card leads the current table" : `This card currently loses to ${name(result.winner_id)}`}. ${after ? `${after} seat${after === 1 ? " still has" : "s still have"} to play.` : "You play last; nobody can respond in this trick."}`
            ));
            if (view.trick.length) reasons.push(choose(
                need > 0 ? winning ? need >= view.hand.length ? "每一墩都要拿，用强牌保住领先。" : "用较小的领先牌拿下这一墩。" : "现在领先不了，先出弱牌。" : winning ? "这张会赢墩，只在没牌可躲时才出。" : "趁它还落后，先把强牌卸掉。",
                need > 0 ? winning ? need >= view.hand.length ? "Every trick is needed, so keep control with a strong card." : "Prefer a smaller current winner to save stronger cards." : "You cannot take the lead now, so spend a weak card." : winning ? "This card currently wins, so it ranks below your ducking choices." : "Shed a stronger card while it still loses."
            ));
            if (card.kind === "tigress") reasons.push(choose(`虎女 (🐯) 要声明为${label(mode)}。`, `Declare the Tigress (🐯) as ${label(mode)}.`));
            const kind = mode || card.kind;
            const kinds = [...view.trick.map(effectiveKind), kind];
            if (kind === "escape") reasons.push(choose("逃跑 (🏳️) 通常输，但全墩逃跑时第一张会赢。", "Escape (🏳️) usually loses, but the first escape wins an all-escape trick."));
            if (kind === "mermaid" && kinds.includes("skull_king")) reasons.push(choose("美人鱼 (🧜) 遇到骷髅王 (💀) 会反胜。", "Mermaid (🧜) beats the Skull King (💀), even with a Pirate (⚔️) present."));
            if (kind === "skull_king" && kinds.includes("mermaid")) reasons.push(choose("已有美人鱼 (🧜)，骷髅王 (💀) 不是最大牌。", "A Mermaid (🧜) is already out, so the Skull King (💀) is not the highest card."));
            if (winning && result.bonus) reasons.push(choose(`本墩有 ${result.bonus} 奖励 (✨)，叫墩准确才兑现。`, `This trick carries ${result.bonus} bonus (✨) points, payable only with an exact bid.`));
            add(choose(`打出 ${cardLabel(card, mode)}`, `Play ${cardLabel(card, mode)}`), reasons, {type: "play", card_id: card.id, ...(mode ? {mode} : {})});
        });
        if (!options.length) add(choose("等合法行动更新", "Wait for legal actions to refresh"), [choose("现在没有能出的牌，等状态更新后再选。", "No card is allowed right now, so wait for a fresh state.")]);
        if (view.led_suit) model.notes.push(choose(`首引是${label(view.led_suit)}，数字牌要跟色。`, `The lead is ${label(view.led_suit)}, so numbered cards must follow suit.`));
        const later = view.trick_order.slice(view.trick_order.indexOf(view.you) + 1);
        const chasing = view.players.filter(player => later.includes(player.player_id) && player.bid > player.won);
        if (chasing.length) model.notes.push(choose(`后面还有 ${chasing.map(player => `${player.name} 缺 ${player.bid - player.won} 墩`).join("、")}，可能继续争墩。`, `Later seats still need tricks: ${chasing.map(player => `${player.name} needs ${player.bid - player.won}`).join(", ")}. They may contest this trick.`));
        return model;
    };
})();
