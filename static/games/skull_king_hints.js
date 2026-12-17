(() => {
    'use strict';
    const suits = {
        green: ['鹦鹉', 'Parrot', '🦜'], yellow: ['宝箱', 'Treasure', '💰'],
        purple: ['地图', 'Map', '🗺️'], black: ['海盗旗', 'Trump', '🏴‍☠️'],
    };
    const specials = {
        escape: ['逃跑', 'Escape', '🏳️'], pirate: ['海盗', 'Pirate', '⚔️'],
        mermaid: ['美人鱼', 'Mermaid', '🧜'], tigress: ['虎女', 'Tigress', '🐯'],
        skull_king: ['骷髅王', 'Skull King', '💀'],
    };

    function effectiveKind(play) {
        return play.card.kind === 'tigress' ? play.mode || 'escape' : play.card.kind;
    }
    function resolve(trick) {
        const kinds = trick.map(effectiveKind);
        let winner = 0;
        if (kinds.includes('skull_king')) winner = kinds.includes('mermaid') ? kinds.indexOf('mermaid') : kinds.indexOf('skull_king');
        else if (kinds.includes('pirate')) winner = kinds.indexOf('pirate');
        else if (kinds.includes('mermaid')) winner = kinds.indexOf('mermaid');
        else {
            const lead = trick.find(play => effectiveKind(play) !== 'escape')?.card.suit;
            const trumps = trick.filter(play => play.card.kind === 'number' && play.card.suit === 'black');
            const candidates = trumps.length ? trumps : trick.filter(play => play.card.kind === 'number' && play.card.suit === lead);
            if (candidates.length) {
                const best = candidates.reduce((first, second) => first.card.rank >= second.card.rank ? first : second);
                winner = trick.indexOf(best);
            }
        }
        let bonus = trick.reduce((total, play) => total + (play.card.rank === 14 ? play.card.suit === 'black' ? 20 : 10 : 0), 0);
        const capture = {pirate: ['mermaid', 20], skull_king: ['pirate', 30], mermaid: ['skull_king', 40]}[kinds[winner]];
        if (capture) bonus += kinds.filter(kind => kind === capture[0]).length * capture[1];
        return {winner_id: trick[winner].player_id, bonus};
    }
    function strength(card, mode) {
        const kind = card.kind === 'tigress' ? mode : card.kind;
        return kind === 'number' ? card.rank / 14 + (card.suit === 'black' ? 1 : 0) :
            {escape: 0, mermaid: 2.5, pirate: 3.2, skull_king: 3.8}[kind];
    }
    function estimateBid(hand, opponents) {
        return hand.reduce((total, card) => {
            if (card.kind !== 'number') return total + {escape: 0, mermaid: .48, pirate: .72, tigress: .70, skull_king: .90}[card.kind];
            const high = card.rank / 14;
            return total + (card.suit === 'black' ? .15 + .7 * high ** 2 : high ** (2 + opponents / 2) / Math.max(1.4, opponents));
        }, 0);
    }

    window.getSkullKingHints = (view, language = 'zh') => {
        const english = language === 'en';
        const choose = (zh, en) => (english ? en : zh);
        const label = key => {
            const info = suits[key] || specials[key];
            return `${info[english ? 1 : 0]} (${info[2]})`;
        };
        const cardLabel = (card, mode) => `${label(card.suit || card.kind)}${card.rank ? ` ${card.rank}` : ''}${mode ? ` → ${label(mode)}` : ''}`;
        const model = {
            step: '',
            summary: '',
            items: [],
            notes: [choose(
                '建议只用你的手牌和公开牌面，不保证结果，也不会替你操作。',
                'Advice uses only your hand and the public table. It is not a guaranteed result and never plays for you.'
            )],
        };
        const add = (title, reasons, action = null, extra = {}) => model.items.push({priority: model.items.length + 1, title, reasons, action, ...extra});

        if (!view) {
            model.step = choose('尚未开局', 'Not started');
            model.summary = choose('尚未开局，现在没有叫墩或出牌。', 'The voyage has not started. There is nothing to bid or play yet.');
            add(choose('先在 Room Control 准备开局', 'Get ready in Room Control'), [choose('开局后先看手牌，再叫墩。', 'Look at your hand before you bid.')]);
            return model;
        }
        const me = view.players.find(player => player.player_id === view.you);
        const name = playerId => view.ghost?.player_id === playerId ? 'Graybeard (👻)' : view.players.find(player => player.player_id === playerId)?.name || '—';
        const actions = view.legal_actions || [];
        const ready = view.ready || [];

        if (view.game_over || view.phase === 'game_over') {
            model.step = choose('对局结束', 'Game over');
            model.summary = choose('全部轮次已经打完，现在只看结果。', 'Every round is finished. Only the results remain.');
            const rounds = (view.score_history || []).flatMap(round => round.players.filter(player => player.player_id === view.you));
            const base = rounds.reduce((total, row) => total + row.base, 0);
            const bonus = rounds.reduce((total, row) => total + row.bonus, 0);
            add(choose('复盘最终得分', 'Review the final standings'), [me ? choose(
                `你的总分是 ${me.total_score}：基础分 ${base} 加奖励分 ${bonus}。看看哪几轮叫准了、哪几轮差了墩。`,
                `Your total is ${me.total_score}: base ${base} and bonus ${bonus}. Check which rounds were exact and which ones were off.`
            ) : choose('查看最终名次和 Score history。', 'Check the final standings and Score history.')]);
            return model;
        }
        if (!me) {
            model.step = choose('旁观中', 'Spectating');
            model.summary = choose('你正在旁观，不能叫墩也不能出牌。', 'You are spectating and cannot bid or play.');
            add(choose('观察公开局势', 'Follow the public table'), [view.phase === 'bidding' ? choose(
                '叫墩还是秘密的，只能看谁已经锁定。',
                'Bids are still secret, so you can only see who has locked in.'
            ) : choose('比较每个人出的牌、已赢墩数和总分。', 'Compare the played cards, tricks won and total scores.')]);
            return model;
        }

        const reviewAction = {trick_review: 'next_trick', round_review: 'next_round', final_review: 'confirm_results'}[view.phase];
        if (reviewAction) {
            const button = {next_trick: 'Next Trick', next_round: 'Next Round', confirm_results: 'Confirm Results'}[reviewAction];
            model.step = {
                trick_review: choose('第 3 步 · 确认本墩', 'Step 3 · Confirm the trick'),
                round_review: choose('第 3 步 · 确认本轮', 'Step 3 · Confirm the round'),
                final_review: choose('第 3 步 · 确认终局', 'Step 3 · Confirm the final result'),
            }[view.phase];
            model.summary = choose(`牌桌暂停中，${ready.length} / ${view.players.length} 人已确认。`, `Review is paused: ${ready.length} / ${view.players.length} players are ready.`);
            const row = view.round_summary?.players.find(player => player.player_id === view.you);
            const winner = view.trick_result?.winner_id;
            const bonus = view.trick_result?.bonus && winner !== view.ghost?.player_id ? view.trick_result.bonus : 0;
            const reason = view.phase === 'trick_review' ? choose(
                `${name(winner)} 赢下本墩${bonus ? `，这一墩带 ${bonus} 奖励(✨)，叫墩准确才兑现` : ''}。下一墩由 ${name(winner)} 先出牌。`,
                `${name(winner)} won the trick${bonus ? `, which carries ${bonus} bonus (✨) points that still need an exact bid` : ''}. ${name(winner)} leads the next trick.`
            ) : view.phase === 'final_review' ? choose(
                `核对全部轮次的基础分、奖励分和总分 ${me.total_score}。`,
                `Check base points, bonuses and your total of ${me.total_score} across the voyage.`
            ) : row ? choose(
                `你本轮赢 ${row.won} 墩、叫 ${row.bid} 墩，${row.exact ? '刚好叫准' : '没叫准'}：基础分 ${row.base}，奖励分 ${row.bonus}，本轮共 ${row.round_score} 分。`,
                `Won ${row.won} / bid ${row.bid}: ${row.exact ? 'exact' : 'missed'}. Base ${row.base} + bonus ${row.bonus} = ${row.round_score}.`
            ) : choose('先看本轮得分明细。', 'Check the round score breakdown first.');
            const done = ready.includes(view.you);
            add(done ? choose('已确认，等其他人', 'Already ready: wait for the crew') : choose(`看完结果，点 ${button}`, `Read the result, then press ${button}`), [reason, choose(
                '全桌都确认后才继续。',
                'Play continues only after everyone confirms.'
            )], !done && actions.includes(reviewAction) ? {type: reviewAction} : null);
            return model;
        }

        if (view.phase === 'bidding') {
            model.step = choose('第 1 步 · 叫墩', 'Step 1 · Bid');
            if (!actions.includes('bid') || me.bid_locked) {
                model.summary = choose(`你的叫墩(🎯) ${me.bid ?? '—'} 已锁定。等其他人锁定后一起公开。`, `Your bid (🎯) of ${me.bid ?? '—'} is locked. Wait for the crew.`);
                add(choose('等叫墩公开再计划出牌', 'Wait for the bids before planning your play'), [choose('锁定后不能改，其他人的叫墩还没公开。', 'A locked bid cannot change, and the bids of the others are still hidden.')]);
                return model;
            }
            const opponents = view.players.length - 1 + Number(Boolean(view.ghost));
            const estimate = estimateBid(view.hand, opponents);
            const best = Math.min(view.cards_dealt, Math.max(0, Math.round(estimate)));
            model.summary = choose(
                `你有 ${view.hand.length} 张牌。先看手牌，数一数有几张大概率能赢墩，再点一个数字、点 Confirm Bid。`,
                `You hold ${view.hand.length} card${view.hand.length === 1 ? '' : 's'}. Read your hand, count the cards likely to win tricks, then pick a number and press Confirm Bid.`
            );
            const trumps = view.hand.filter(card => card.suit === 'black').length;
            const characters = view.hand.filter(card => card.kind !== 'number' && card.kind !== 'escape').length;
            [best, best - 1, best + 1].filter(bid => bid >= 0 && bid <= view.cards_dealt).forEach(bid => add(
                choose(`叫 ${bid} 墩`, `Bid ${bid}`),
                [choose(
                    `这手牌大约能赢 ${estimate.toFixed(1)} 墩：王牌海盗旗(🏴‍☠️) ${trumps} 张，能争墩的角色牌 ${characters} 张。`,
                    `This hand should win about ${estimate.toFixed(1)} tricks: ${trumps} Trump (🏴‍☠️) cards and ${characters} trick-taking characters.`
                ), bid === 0 ? choose(
                    `叫 0 就是保证一墩都不赢。成功得 ${view.cards_dealt * 10} 分，只要赢一墩就倒扣 ${view.cards_dealt * 10} 分。`,
                    `A zero bid promises no tricks at all. It pays ${view.cards_dealt * 10} if you win nothing and costs ${view.cards_dealt * 10} if you take a trick.`
                ) : choose(
                    `叫准得 ${bid * 20} 分，每差一墩扣 10 分。` + (bid === best ? '这个数和手牌强度最接近。' : bid < best ? '比手牌保守，强牌可能让你不小心多赢。' : '比手牌激进，需要多赢几墩才够。'),
                    `An exact bid pays ${bid * 20}, and each trick of error costs 10.` + (bid === best ? ' This matches your hand best.' : bid < best ? ' This is the safer side, but strong cards can be hard to shed.' : ' This is the bolder side and needs more winners.')
                )], {type: 'bid', bid}
            ));
            model.notes.push(choose('一墩就是每人各出一张牌，牌最大的人赢走。', 'A trick is one card from each player, and the strongest card takes it.'));
            model.notes.push(choose('选好数字后点 Confirm Bid 锁定。Hint 不会替你锁定。', 'Pick your bid, then press Confirm Bid. Hint never locks it for you.'));
            return model;
        }

        const need = me.bid - me.won;
        const target = need > 0 ? choose(
            need > view.hand.length ? '准确已不可达，尽量多赢。' : need === view.hand.length ? '每一墩都要拿。' : '拿够之后就要避让。',
            need > view.hand.length ? 'An exact bid is out of reach, so take tricks to cut the error.' : need === view.hand.length ? 'Every remaining trick is needed.' : 'Take what you need, then duck.'
        ) : need === 0 ? choose(
            `多赢会破坏准确叫墩${me.bonus ? `，还会丢掉 ${me.bonus} 奖励分` : ''}。`,
            `Another win breaks the exact bid${me.bonus ? ` and forfeits ${me.bonus} pending bonus points` : ''}.`
        ) : choose(
            me.bid === 0 ? `零叫罚分固定为 ${view.cards_dealt * 10}，少赢也挽回不了。` : '继续避让以免再丢分。',
            me.bid === 0 ? `The zero-bid penalty is fixed at ${view.cards_dealt * 10}, so ducking cannot undo it.` : 'Keep ducking to avoid more penalty.'
        );
        model.step = choose('第 2 步 · 出牌', 'Step 2 · Play');
        if (view.phase !== 'playing' || view.current_turn !== view.you || !actions.includes('play')) {
            model.summary = choose(`现在是 ${name(view.current_turn)} 出牌，还没轮到你。${target}`, `${name(view.current_turn)} is acting. ${target}`);
            add(choose('等轮到自己，先看公开牌面', 'Wait for your turn and watch the table'), [choose(
                '先看每个人的叫墩和已赢墩数，想好轮到自己时出哪张。',
                'Check each bid and the tricks already won, then plan the card you will play.'
            )]);
            return model;
        }

        const after = Math.max(0, (view.trick_order.length || view.players.length + Number(Boolean(view.ghost))) - view.trick.length - 1);
        const legal = new Set(view.legal_card_ids);
        const options = [];
        view.hand.filter(card => legal.has(card.id)).forEach(card => {
            (card.kind === 'tigress' ? ['escape', 'pirate'] : [null]).forEach(mode => {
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

        const needLine = need > 0 ? choose(`还差 ${need} 墩`, `You need ${need} more trick${need === 1 ? '' : 's'}`)
            : need === 0 ? choose('已经赢够叫墩数，当前目标是避让', 'You already have your bid. Aim to duck')
            : choose('已经多赢了，叫不准了', 'You are already over target');
        model.summary = choose(
            `轮到你：已赢 ${me.won} 墩 / 叫 ${me.bid} 墩，${needLine}。${target}`,
            `Your turn: won ${me.won} / bid ${me.bid}. ${needLine}. ${target}`
        );
        const tableKinds = view.trick.map(effectiveKind);
        const leader = view.trick.length ? view.trick.find(play => play.player_id === resolve(view.trick).winner_id) : null;
        options.slice(0, 3).forEach(option => {
            const {card, mode, result, winning} = option;
            const reasons = [];
            if (!view.trick.length) {
                reasons.push(choose(
                    need > 0 ? '你是这一墩第一个出牌的人。出强牌更容易拿下这一墩。' : '你是这一墩第一个出牌的人。出弱牌，把这一墩让给别人。',
                    need > 0 ? 'You lead this trick, so a stronger card makes it easier to take it.' : 'You lead this trick, so a weaker card lets someone else take it.'
                ));
            } else {
                const leaderText = choose(`${name(leader.player_id)} 的 ${cardLabel(leader.card, leader.mode)}`, `${name(leader.player_id)} with ${cardLabel(leader.card, leader.mode)}`);
                reasons.push(winning ? choose(
                    `现在桌上领先的是 ${leaderText}，你出这张能压过它。`,
                    `Currently winning: ${leaderText}. This card beats it.`
                ) : choose(
                    `现在桌上领先的是 ${leaderText}，你出这张赢不过它。`,
                    `Currently winning: ${leaderText}. This card loses to it.`
                ));
                reasons.push(after ? choose(
                    `后面还有 ${after} 个人没出牌，他们可能打出更大的牌。`,
                    `${after} seat${after === 1 ? ' still has' : 's still have'} to play and could beat this.`
                ) : choose(
                    '你是最后一个出牌的，这一墩的结果就此确定。',
                    'You play last; nobody can respond in this trick.'
                ));
            }
            if (view.trick.length) {
                if (need > 0) {
                    if (!winning) reasons.push(choose(
                        '这张现在赢不了这一墩，留着去争后面的墩。',
                        'This cannot win the trick right now, so keep it for a later one.'
                    ));
                    else if (need >= view.hand.length) reasons.push(choose(
                        '每一墩都要拿，这张够强，能稳稳拿下一墩。',
                        'Every trick is needed, and this card keeps control.'
                    ));
                    else reasons.push(choose(
                        `你还差 ${need} 墩，这张刚好够赢，先把更强的牌留到后面。`,
                        `You still need ${need} more, and this smaller current winner saves your stronger cards.`
                    ));
                } else if (need === 0) {
                    reasons.push(winning ? choose(
                        '你已经赢够了，这张再赢一墩就会扣分，只有没牌可躲时才出。',
                        'You already have your bid, so this card currently wins and ranks below your ducking choices.'
                    ) : choose(
                        '你已经赢够了，这张正好输掉这一墩，还能顺便把强牌用掉。',
                        'Shed a stronger card while it still loses.'
                    ));
                } else {
                    reasons.push(winning ? choose(
                        '已经多赢了，这张再赢只会扩大损失。',
                        'You are already over your bid, and another win only adds to the loss.'
                    ) : choose(
                        '已经多赢了，这张输掉正合适。',
                        'You are already over your bid, and this card ducks.'
                    ));
                }
            }
            if (card.kind === 'tigress') reasons.push(choose(`虎女(🐯)要选身份：这张按${label(mode)}处理。`, `Declare the Tigress (🐯) as ${label(mode)}.`));
            const kind = mode || card.kind;
            const kinds = [...tableKinds, kind];
            if (kind === 'escape') reasons.push(choose('逃跑(🏳️)通常必输。只有全墩都是逃跑时，第一张逃跑才会赢。', 'Escape (🏳️) usually loses, but the first escape wins an all-escape trick.'));
            if (kind === 'mermaid' && kinds.includes('skull_king')) reasons.push(choose('同一墩有骷髅王(💀)，美人鱼(🧜)会反赢，连海盗(⚔️)都不怕。', 'Mermaid (🧜) beats the Skull King (💀), even with a Pirate (⚔️) present.'));
            if (kind === 'skull_king' && kinds.includes('mermaid')) reasons.push(choose('桌上已有美人鱼(🧜)，骷髅王(💀)不是最大的牌。', 'A Mermaid (🧜) is already out, so the Skull King (💀) is not the highest card.'));
            if ((kind === 'pirate' || kind === 'mermaid') && tableKinds.includes(kind)) reasons.push(choose(`桌上已经有${label(kind)}，同样的角色牌先出的赢。`, `A ${label(kind)} is already out, and the earliest one wins.`));
            if (winning && result.bonus) reasons.push(choose(`这一墩带 ${result.bonus} 奖励(✨)，叫墩准确才兑现。`, `This trick carries ${result.bonus} bonus (✨) points, payable only with an exact bid.`));
            add(choose(`打出 ${cardLabel(card, mode)}`, `Play ${cardLabel(card, mode)}`), reasons, {type: 'play', card_id: card.id, ...(mode ? {mode} : {})}, {leads: winning});
        });
        if (!options.length) add(choose('等合法行动更新', 'Wait for legal actions to refresh'), [choose('现在没有能出的牌，等状态更新后再选。', 'No card is allowed right now, so wait for a fresh state.')]);
        const top = options[0];
        model.notes.push(top && top.card.kind === 'tigress' ? choose(
            '怎么操作：点虎女(🐯)，再选 ⚔️ Pirate 或 🏳️ Escape。',
            'How to play it: tap the Tigress (🐯), then choose ⚔️ Pirate or 🏳️ Escape.'
        ) : choose(
            '怎么操作：点手牌里的这张牌，再点 Play Card。',
            'How to play it: tap the card in your hand, then press Play Card.'
        ));
        if (view.led_suit) {
            const blocked = view.hand.some(card => !legal.has(card.id));
            model.notes.push(blocked ? choose(
                `首引是${label(view.led_suit)}。规则要求：手里有这一色的数字牌就必须先出这一色，所以变灰的牌这一墩不能出。`,
                `The lead is ${label(view.led_suit)}, so numbered cards must follow suit. The greyed cards cannot be played in this trick.`
            ) : choose(
                `首引是${label(view.led_suit)}，你手里没有这一色的数字牌，所以出什么数字牌都可以。`,
                `The lead is ${label(view.led_suit)} and you hold none of it, so any numbered card is legal.`
            ));
        }
        const later = view.trick_order.slice(view.trick_order.indexOf(view.you) + 1);
        const chasing = view.players.filter(player => later.includes(player.player_id) && player.bid > player.won);
        if (chasing.length) model.notes.push(choose(
            `后面还有 ${chasing.map(player => `${player.name} 缺 ${player.bid - player.won} 墩`).join('、')}，他们可能继续抢这一墩。`,
            `Later seats still need tricks: ${chasing.map(player => `${player.name} needs ${player.bid - player.won}`).join(', ')}. They may contest this trick.`
        ));
        return model;
    };
})();
