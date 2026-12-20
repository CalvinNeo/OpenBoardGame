(() => {
  "use strict";
  const panel = document.getElementById("gamblerGamblePanel");
  const header = document.getElementById("gamblerGambleHeaderActions");
  const tooltip = document.getElementById("gamblerGambleTooltip");
  const byId = suffix => document.getElementById(`gamblerGamble${suffix}`);
  let view = null;
  let pending = false;
  let pendingTimer = null;
  let tipTimer = null;
  let selection = null;
  let renderSignature = null;
  let helpWidget = null;
  let explainWidget = null;

  const SEAT_SHAPES = ["●", "■", "▲", "◆"];

  const GAMBLER_GAMBLE_EXPLAIN = {
    status: {
      zh: "Status · 状态：告诉你现在轮到谁以及需要做什么。轮到你时房间控制收起后会显示红边。",
      en: "Status: who acts now and what the table is waiting for. When it is your turn the collapsed room controls show a red edge."
    },
    round: {
      zh: "Round · 轮数：本局已经进行到第几轮。庄家牌(🎩)每轮传给左手边玩家，所以每轮的起始玩家都会变化。",
      en: "Round: how many rounds have been played. The dealer card (🎩) passes to the left every round, so the starting player changes each time."
    },
    dealer: {
      zh: "Dealer(🎩) · 庄家：起始玩家明出一张运势牌(🍀)，并且可以在开牌前加注 1 枚筹码(💰)到加一或减一。",
      en: "Dealer (🎩): the starting player plays a luck card (🍀) face up and may add one chip (💰) to plus one or minus one before the reveal.",
    },
    raise: {
      zh: "Raise · 庄家加注：庄家从自己的筹码(💰)里付 1 枚，把总和加一或减一。放了就不能收回，也不能放两枚。",
      en: "Raise: the dealer pays 1 chip (💰) from their own money to move the total by plus one or minus one. A placed chip cannot be taken back and only one chip may be placed."
    },
    pool: {
      zh: "Risk pool(🎰) · 风险资金池：无人中奖时筹码最多的人把自己筹码的一半放进来。池内金额达到玩家人数时立即平均分给所有人，余数留在池里。",
      en: "Risk pool (🎰): when nobody wins, the players with the most chips pay half of their chips into it. Once the pool holds at least the player count it is split evenly and the remainder stays."
    },
    played: {
      zh: "Played luck cards(🍀) · 已出的运势牌：庄家的牌明置，其他人的牌暗置，直到开牌才公开。暗牌只有本人可见。",
      en: "Played luck cards (🍀): the dealer card is face up and every other card is face down until the reveal. A face-down card is visible only to its owner."
    },
    total: {
      zh: "Total · 总和：所有运势牌(🍀)数值加上庄家加注。总和等于某个赌徒牌(🎲)号码时，持有该号码的玩家各自领钱。",
      en: "Total: every luck card (🍀) plus the dealer raise. When it matches a gambler number (🎲), every player holding that number is paid."
    },
    result: {
      zh: "Round result · 本轮结算：列出每张中奖赌徒牌(🎲)的收入、无人中奖时的罚金以及风险资金池(🎰)的平分。",
      en: "Round result: income for every winning gambler card (🎲), the penalty when nobody wins, and any split of the risk pool (🎰)."
    },
    chips: {
      zh: "Chips(💰) · 你的筹码：开局 3 枚。招募赌徒牌(🎲)要付费，中奖时从公共堆领钱，公共堆不限量。",
      en: "Chips (💰): you start with 3. Recruiting a gambler card (🎲) costs chips and winning pays from the public stack, which is unlimited."
    },
    hand: {
      zh: "Luck cards(🍀) · 你的运势牌：每轮打出一张，轮末收回。别人只能看到你手里有几张。数值范围是 -1 到 3。",
      en: "Luck cards (🍀): you play one each round and take it back at the end. Other players only see how many you hold. Values run from -1 to 3."
    },
    own_gamblers: {
      zh: "Your gamblers(🎲) · 你的赌徒牌：号码就是中奖号码。豪赌模式(🔥)的牌中奖时领豪赌收入并翻回普通模式。",
      en: "Your gamblers (🎲): the number is the winning number. A card in gamble mode (🔥) pays the gamble income and flips back to normal when it wins."
    },
    market: {
      zh: "Market · 市场：按号码分类的赌徒牌(🎲)。售完不补牌。每张牌上标注普通收入、豪赌收入(🔥)、招募费和附赠的运势牌(🍀)。",
      en: "Market: gambler cards (🎲) sorted by number and never restocked. Each card shows normal income, gamble income (🔥), recruit cost and any bonus luck card (🍀)."
    },
    players: {
      zh: "Players · 玩家：筹码数、赌徒牌(🎲)和翻面状态全部公开，运势牌(🍀)只显示张数。",
      en: "Players: chips, gambler cards (🎲) and flipped states are public, while luck cards (🍀) are shown only as a count."
    },
    log: {
      zh: "Activity · 记录：公开的行动记录，暗出的运势牌在开牌前不会显示数值。",
      en: "Activity: the public log. A face-down luck card shows no value until the reveal."
    },
    card_luck: {
      zh: "Luck card(🍀) · 运势牌：点选后可以打出。打出后本轮不能再换牌，轮末收回。",
      en: "Luck card (🍀): select it to play it. You cannot change the card once it is played and you take it back at the end of the round."
    },
    card_gambler: {
      zh: "Gambler card(🎲) · 赌徒牌：招募阶段可以把一张普通模式的牌翻到豪赌模式(🔥)，翻面后中奖收入更高，但中奖后会翻回普通模式。",
      en: "Gambler card (🎲): during recruit you may flip a normal card into gamble mode (🔥). It pays more when it wins and flips back afterwards."
    },
    card_market: {
      zh: "Market card(🎲) · 市场牌：点选后可以招募，需要支付牌面费用。0 号只有在你没有筹码时才能招募，4 号与 8 号费用为 10。",
      en: "Market card (🎲): select it to recruit it and pay the printed cost. Number 0 can only be recruited with no chips, and 4 and 8 cost 10."
    },
    card_played: {
      zh: "Played card(🍀) · 已出的牌：庄家的牌明置，其余暗置。开牌后全部公开并计入总和。",
      en: "Played card (🍀): the dealer card is face up and the rest are face down. All of them are revealed and counted in the total."
    },
    raise_plus: {
      zh: "Raise +1 · 加注加一：把 1 枚筹码(💰)放到庄家牌(🎩)的加一位，总和加 1。筹码付给公共堆，不能收回。",
      en: "Raise +1: put one chip (💰) on the plus side of the dealer card (🎩) so the total grows by 1. The chip goes to the public stack and cannot be taken back."
    },
    raise_minus: {
      zh: "Raise -1 · 加注减一：把 1 枚筹码(💰)放到庄家牌(🎩)的减一位，总和减 1。筹码付给公共堆，不能收回。",
      en: "Raise -1: put one chip (💰) on the minus side of the dealer card (🎩) so the total drops by 1. The chip goes to the public stack and cannot be taken back."
    },
    raise_skip: {
      zh: "No raise · 不加注：不放筹码，直接开牌结算。",
      en: "No raise: place no chip and go straight to the reveal."
    },
    continue: {
      zh: "Continue · 继续：确认你已经看完本轮结算。所有玩家都确认后才进入招募阶段，机器人会自动确认。",
      en: "Continue: confirm that you have read the round result. Recruiting starts only after every player confirms, and bots confirm on their own."
    },
    pass: {
      zh: "Pass · 跳过：本轮不招募也不翻面。跳过不会损失筹码。",
      en: "Pass: neither recruit nor flip this round. Passing costs nothing."
    },
    confirm_buy: {
      zh: "确认：对选中的牌执行当前行动。",
      en: "Confirm: run the current action on the selected card."
    },
    confirm_cancel: {
      zh: "取消选择，回到牌桌。点击周围空白也可以取消选择。",
      en: "Cancel the selection and return to the table. Clicking empty space also cancels."
    },
    winner: {
      zh: "Winner(🏆) · 获胜者：4 号或 8 号在豪赌模式(🔥)中奖时立即获胜，或者有人收入后资金达到 20 时资金最多者获胜。",
      en: "Winner (🏆): a gamble mode (🔥) 4 or 8 that wins takes the game at once, otherwise the richest player wins once someone reaches 20 after income."
    },
    player_row: {
      zh: "Player · 玩家：颜色和形状标记加上全名。筹码(💰)与赌徒牌(🎲)公开，运势牌(🍀)只显示张数。",
      en: "Player: a colour and shape marker with the full name. Chips (💰) and gamblers (🎲) are public and luck cards (🍀) show only a count."
    }
  };

  const GAMBLER_GAMBLE_HELP_CONFIG = {
    gameId: "gambler_gamble",
    title: { zh: "豪赌之夜 · Gambler × Gamble!!", en: "Gambler × Gamble!!" },
    basic: {
      win: {
        zh: "把运势牌(🍀)相加，总和等于你持有的赌徒牌(🎲)号码时你从公共堆领钱。有人收入后资金达到 20 时资金最多者获胜，4 号或 8 号在豪赌模式(🔥)中奖则立即获胜。",
        en: "Add up the luck cards (🍀) and when the total matches a gambler number (🎲) you hold, you take money from the public stack. Once someone reaches 20 after income the richest player wins, and a gamble mode (🔥) 4 or 8 that wins takes the game at once."
      },
      turn: {
        zh: "每轮先出牌，庄家(🎩)明出而其余人暗出，然后庄家决定是否加注 1 枚筹码(💰)，开牌结算后每人再招募、翻面或跳过。",
        en: "Each round everyone plays a card, with the dealer (🎩) face up and the rest face down, then the dealer decides whether to raise one chip (💰), and after the reveal everyone recruits, flips or passes."
      },
      key: {
        zh: "算清暗牌的总和会落在哪里，让自己的号码更容易被命中，并用豪赌模式(🔥)把一次命中换成大额收入。",
        en: "Work out where the hidden cards can push the total, make your own numbers easier to hit, and use gamble mode (🔥) to turn one hit into a big payout."
      }
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标", en: "Goal" },
        html: {
          zh: "<p>3 到 4 人。每轮所有人各出一张运势牌(🍀)并求和，总和等于某个赌徒牌(🎲)的号码时，所有持有该号码的玩家各自从公共堆领钱。</p><p>先让资金达到 20 并成为资金最多的人，或者让 4 号或 8 号在豪赌模式(🔥)中奖，就能获胜(🏆)。</p>",
          en: "<p>For 3 to 4 players. Every round each player plays one luck card (🍀) and the cards are added up. When the total matches a gambler number (🎲), every player holding that number takes money from the public stack.</p><p>You win (🏆) by reaching 20 chips as the richest player, or by winning with a gamble mode (🔥) 4 or 8.</p>"
        }
      },
      {
        id: "round",
        label: { zh: "一轮流程", en: "A round" },
        html: {
          zh: "<p>庄家(🎩)先明出一张运势牌(🍀)，其余玩家按顺时针各暗出一张。暗牌只有本人可见，但所有人可以口头谈论自己的牌。</p><p>所有人出完后，庄家可以把自己持有的 1 枚筹码(💰)放到庄家牌的加一位或减一位，也可以不放。放了就不能收回，也不能放两枚。</p><p>开牌结算后，从庄家开始顺时针，每人招募一张赌徒牌(🎲)、把一张自己的赌徒牌翻到豪赌模式(🔥)，或者跳过。最后所有人收回运势牌，庄家牌传给左手边玩家。</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_play_mobile.png'><img src='/static/assets/gambler_gamble/help_play_desktop.png' alt='出牌时的界面' loading='lazy'></picture><ol class='gg-help-legend'><li>状态行：现在轮到谁、要做什么</li><li>庄家(🎩)：本轮明牌出牌的人</li><li>桌面：庄家明牌、其余人暗牌</li><li>目前看得见的总和</li><li>我的运势牌(🍀)：点一张打出</li><li>我的赌徒牌(🎲)：号码、普通收入与豪赌收入(🔥)</li></ol></figure><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_raise_mobile.png'><img src='/static/assets/gambler_gamble/help_raise_desktop.png' alt='庄家加注时的界面' loading='lazy'></picture><ol class='gg-help-legend'><li>状态行：庄家决定是否加注</li><li>桌面：所有人的牌都已出完</li><li>目前看得见的总和</li><li>加注按钮：加一或减一各付 1 枚筹码(💰)，不加注则直接开牌</li><li>我的筹码(💰)：加注从这里扣</li></ol></figure>",
          en: "<p>The dealer (🎩) plays one luck card (🍀) face up and everyone else plays one face down in clockwise order. A face-down card is visible only to its owner, although players may talk about their cards.</p><p>Once everyone has played, the dealer may put one chip (💰) from their own money on the plus or minus side of the dealer card, or place nothing. A placed chip cannot be taken back and only one chip may be placed.</p><p>After the reveal, starting from the dealer and going clockwise, each player recruits one gambler card (🎲), flips one of their own cards into gamble mode (🔥), or passes. Everyone takes their luck cards back and the dealer card passes to the left.</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_play_mobile.png'><img src='/static/assets/gambler_gamble/help_play_desktop.png' alt='The table while playing a card' loading='lazy'></picture><ol class='gg-help-legend'><li>Status line: whose turn it is and what to do</li><li>Dealer (🎩): the player who plays face up this round</li><li>Table: the dealer card is face up and the others are face down</li><li>The total you can see so far</li><li>Your luck cards (🍀): tap one to play it</li><li>Your gambler cards (🎲): number, normal income and gamble income (🔥)</li></ol></figure><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_raise_mobile.png'><img src='/static/assets/gambler_gamble/help_raise_desktop.png' alt='The table while the dealer raises' loading='lazy'></picture><ol class='gg-help-legend'><li>Status line: the dealer decides whether to raise</li><li>Table: everyone has played a card</li><li>The total you can see so far</li><li>Raise buttons: plus or minus each costs 1 chip (💰), and no raise reveals at once</li><li>Your chips (💰): the raise is paid from here</li></ol></figure>"
        }
      },
      {
        id: "settle",
        label: { zh: "开牌结算", en: "Reveal and payout" },
        html: {
          zh: "<p>同时翻开所有运势牌(🍀)并求和，再加上庄家的加注。总和等于某个赌徒牌(🎲)号码时，所有持有该号码的玩家各自领取该赌徒的收入，同一个人持有多张同号牌就领多份。</p><p>普通模式的 0、4、8 号中奖时不发钱，而是把自己翻到豪赌模式(🔥)。豪赌模式的牌中奖时领取豪赌收入并翻回普通模式。4 号与 8 号在豪赌模式中奖则立即获胜(🏆)。</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_settle_mobile.png'><img src='/static/assets/gambler_gamble/help_settle_desktop.png' alt='开牌结算后的界面' loading='lazy'></picture><ol class='gg-help-legend'><li>状态行：已结算，等所有人确认</li><li>桌面：所有运势牌(🍀)都已翻开</li><li>总和与中奖号码</li><li>结算面板：谁中了多少</li><li>Continue：所有人确认后才进入招募</li></ol></figure>",
          en: "<p>Turn every luck card (🍀) face up at the same time and add them together with the dealer raise. When the total matches a gambler number (🎲), every player holding that number takes that gambler income, and one player holding several copies of the number takes it several times.</p><p>A normal 0, 4 or 8 that wins pays nothing and flips itself into gamble mode (🔥). A gamble mode card that wins pays the gamble income and flips back to normal. A gamble mode 4 or 8 that wins takes the game at once (🏆).</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_settle_mobile.png'><img src='/static/assets/gambler_gamble/help_settle_desktop.png' alt='The table after the reveal' loading='lazy'></picture><ol class='gg-help-legend'><li>Status line: the round is settled and waits for everyone</li><li>Table: every luck card (🍀) is face up</li><li>The total and the winning number</li><li>Result panel: who won how much</li><li>Continue: recruiting starts once everyone has confirmed</li></ol></figure>"
        }
      },
      {
        id: "bust",
        label: { zh: "无人中奖", en: "Nobody wins" },
        html: {
          zh: "<p>总和不在 0 到 9 之间，或者没有任何人持有该号码，就是无人中奖。此时筹码最多的人把自己筹码的一半向下取整放进风险资金池(🎰)，并列最多则全部都要付。</p><p>风险资金池(🎰)内的金额达到或超过玩家人数时，立即平均分给所有玩家，除不尽的余数留在池里。</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_bust_mobile.png'><img src='/static/assets/gambler_gamble/help_bust_desktop.png' alt='无人中奖时的界面' loading='lazy'></picture><ol class='gg-help-legend'><li>状态行：已结算，等所有人确认</li><li>桌面：所有运势牌(🍀)都已翻开</li><li>总和与没人持有</li><li>结算面板：谁付了多少进风险资金池(🎰)，以及是否已经平分</li><li>风险资金池(🎰)余额</li><li>Continue：所有人确认后才进入招募</li></ol></figure>",
          en: "<p>If the total falls outside 0 to 9, or nobody holds that number, nobody wins. The players with the most chips then pay half of their chips, rounded down, into the risk pool (🎰), and everyone tied for the most pays.</p><p>As soon as the risk pool (🎰) holds at least the number of players, it is split evenly between everyone and the remainder stays in the pool.</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_bust_mobile.png'><img src='/static/assets/gambler_gamble/help_bust_desktop.png' alt='The table when nobody wins' loading='lazy'></picture><ol class='gg-help-legend'><li>Status line: the round is settled and waits for everyone</li><li>Table: every luck card (🍀) is face up</li><li>The total and the fact that nobody holds it</li><li>Result panel: who paid how much into the risk pool (🎰) and whether it was split</li><li>Risk pool (🎰) balance</li><li>Continue: recruiting starts once everyone has confirmed</li></ol></figure>"
        }
      },
      {
        id: "recruit",
        label: { zh: "招募与翻面", en: "Recruit and flip" },
        html: {
          zh: "<p>招募一张赌徒牌(🎲)要支付牌面费用，费用从你的筹码(💰)里扣。牌面标注附赠运势牌(🍀)时同时获得一张该数值的运势牌，每种数值每人最多持有一张。</p><p>0 号费用为 0，但只有在你没有任何筹码时才能招募。4 号与 8 号费用为 10。翻面不花钱，把一张普通模式的牌翻到豪赌模式(🔥)后它的中奖收入更高。</p><p>市场售完不补牌，你面前的赌徒牌没有上限，也可以重复购买同号。</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_recruit_mobile.png'><img src='/static/assets/gambler_gamble/help_recruit_desktop.png' alt='招募与翻面时的界面' loading='lazy'></picture><ol class='gg-help-legend'><li>状态行：招募、翻面或跳过</li><li>我的筹码(💰)：招募费用从这里扣</li><li>我的赌徒牌(🎲)：点一张翻到豪赌模式(🔥)</li><li>Pass：不招募也不翻面</li><li>市场：点一张招募</li></ol></figure>",
          en: "<p>Recruiting a gambler card (🎲) costs the printed price, paid from your chips (💰). A card that shows a bonus luck card (🍀) also gives you one luck card of that value, and each player holds at most one card of each value.</p><p>Number 0 costs nothing but can only be recruited when you have no chips at all. Numbers 4 and 8 cost 10. Flipping is free and moves a normal card into gamble mode (🔥), where it pays more when it wins.</p><p>The market never restocks, and there is no limit on the gambler cards in front of you, so you may buy the same number again.</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_recruit_mobile.png'><img src='/static/assets/gambler_gamble/help_recruit_desktop.png' alt='The table while recruiting or flipping' loading='lazy'></picture><ol class='gg-help-legend'><li>Status line: recruit, flip or pass</li><li>Your chips (💰): the recruit cost is paid from here</li><li>Your gambler cards (🎲): tap one to flip it into gamble mode (🔥)</li><li>Pass: neither recruit nor flip</li><li>Market: tap a card to recruit it</li></ol></figure>"
        }
      },
      {
        id: "end",
        label: { zh: "终局", en: "Ending" },
        html: {
          zh: "<p>4 号或 8 号在豪赌模式(🔥)中奖时，持有者立即获胜(🏆)。</p><p>有人获得收入后，只要有人资金达到或超过 20，资金最多的人获胜。资金并列时比较谁持有的赌徒牌(🎲)更少，仍并列则共同获胜。</p>",
          en: "<p>When a gamble mode (🔥) 4 or 8 wins, its holder takes the game at once (🏆).</p><p>Once someone has taken income and any player holds 20 chips or more, the richest player wins. A tie on chips is broken by holding fewer gambler cards (🎲), and a remaining tie is a shared win.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Online notes" },
        html: {
          zh: "<p>开局从庄家开始顺时针，每人从 1、2、3 号里选两张不同号码的赌徒牌(🎲)。</p><p>点击 Explain 再点选带虚线的元素即可查看解释，灰色按钮也可以解释，滑动只滚动不会打开解释。按 Esc 退出解释或关闭弹窗。选中一张牌后点不合法位置不会取消选中，点击周围空白才会取消。</p><p>Hint 位于 Help 左边，按当前合法行动列出优先级和理由，只使用你可见的信息，不会替你行动。</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_online_mobile.png'><img src='/static/assets/gambler_gamble/help_online_desktop.png' alt='表头按钮的位置' loading='lazy'></picture><ol class='gg-help-legend'><li>Hint：按当前局面给出建议</li><li>Help：这份说明</li><li>状态行：随时告诉你现在该做什么</li></ol></figure><p class='gg-help-note'>Explain 按钮在房间控制面板里。</p>",
          en: "<p>The game starts with a draft: from the dealer and going clockwise, each player takes two gambler cards (🎲) from numbers 1, 2 and 3, and the two cards must show different numbers.</p><p>Press Explain and then tap a dashed element to read it, including greyed out buttons, while swiping only scrolls. Esc leaves Explain or closes a dialog. Selecting a card and tapping an illegal spot keeps the selection, and tapping empty space cancels it.</p><p>Hint sits to the left of Help and ranks your current legal actions with reasons. It uses only what you can see and never acts for you.</p><figure class='gg-help-figure'><picture><source media='(max-width: 600px)' srcset='/static/assets/gambler_gamble/help_online_mobile.png'><img src='/static/assets/gambler_gamble/help_online_desktop.png' alt='Where the header buttons are' loading='lazy'></picture><ol class='gg-help-legend'><li>Hint: advice for the current position</li><li>Help: this guide</li><li>Status line: always tells you what to do next</li></ol></figure><p class='gg-help-note'>The Explain button lives in the room controls.</p>"
        }
      }
    ]
  };

  function initGamblerGambleHelpExplain() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(GAMBLER_GAMBLE_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: "gambler_gamble",
      attribute: "data-gambler-gamble-explain",
      explanations: GAMBLER_GAMBLE_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#gamblerGambleHelpBtn", "#gamblerGambleHintBtn", "#gamblerGambleExplainBtn", ".obg-hint-dialog"]
    });
    byId("HelpBtn")?.addEventListener("click", () => { explainWidget?.exit(); helpWidget.open(); });
    byId("ExplainBtn")?.addEventListener("click", () => explainWidget?.toggle());
    byId("HintBtn")?.addEventListener("click", () => hintWidget.open());
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function tip(node, message, key) {
    node.dataset.ggTip = message;
    node.tabIndex = 0;
    if (key) node.dataset.gamblerGambleExplain = key;
    return node;
  }
  function player(id) { return view?.players.find(row => row.player_id === id) || null; }
  function playerName(id) { return player(id)?.name || id || "—"; }
  function seatIndex(id) { return view ? Math.max(0, view.turn_order.indexOf(id)) : 0; }
  function seatClass(id) { return `gg-seat-${seatIndex(id) % 4}`; }
  function marker(id) { return SEAT_SHAPES[seatIndex(id) % SEAT_SHAPES.length]; }
  function roundOrder() {
    if (!view) return [];
    const index = view.turn_order.indexOf(view.start_player);
    return index < 0 ? [...view.turn_order] : view.turn_order.slice(index).concat(view.turn_order.slice(0, index));
  }
  function sameAction(left, right) {
    if (left.type !== right.type) return false;
    if (left.type === "draft_pick" || left.type === "recruit") return left.number === right.number;
    if (left.type === "play_card") return left.value === right.value;
    if (left.type === "raise") return left.delta === right.delta;
    if (left.type === "flip") return left.card_id === right.card_id;
    return true;
  }
  function legal(action) { return !!view && view.legal_actions.some(row => sameAction(row, action)); }
  function can(action) { return !pending && !!view && socket.connected && legal(action); }
  function spec(number) { return view?.catalog.gamblers[String(number)] || null; }
  function incomeLabel(value) { return value ? `🎲 ${value}` : "🎲 flip"; }
  function gambleLabel(row) {
    if (!row) return "🔥 —";
    if (row.instant_win_on_gamble_win) return "🔥 WIN";
    return `🔥 ${row.gamble_income}`;
  }
  function dispatch(action) {
    if (!can(action)) return false;
    pending = true;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pending = false; renderActions(); }, 2500);
    selection = null;
    renderActions();
    sendAction(action);
    return true;
  }
  function hideTip() { clearTimeout(tipTimer); tooltip.classList.add("hidden"); }
  function showTip(target, autoHide) {
    if (!target || explainWidget?.isActive() || helpWidget?.isOpen() || hintWidget.isOpen()) return;
    clearTimeout(tipTimer);
    tooltip.textContent = target.dataset.ggTip;
    tooltip.classList.remove("hidden");
    const rect = target.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, innerWidth - box.width - 12));
    const top = rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }

  function luckCard(value, options = {}) {
    const card = el("div", `gg-card gg-luck-card ${value < 0 ? "is-negative" : value === 0 ? "is-zero" : "is-positive"}`);
    card.append(el("span", "gg-card-top", "🍀"), el("strong", "gg-card-value", String(value)));
    if (options.explain) tip(card, options.tip || `Luck card(🍀) ${value}`, options.explain);
    if (options.select) {
      card.dataset.ggSelect = options.select;
      card.dataset.ggValue = String(value);
      card.classList.add("is-selectable");
    }
    return card;
  }

  function gamblerFace(number, gamble) {
    const row = spec(number);
    const face = el("div", `gg-card gg-gambler-card ${gamble ? "is-gamble" : ""}`);
    const top = el("div", "gg-card-head");
    top.append(el("strong", "gg-card-number", String(number)), el("span", "gg-card-mode", gamble ? "🔥" : "🎲"));
    const body = el("div", "gg-card-body");
    body.append(el("span", "gg-card-line", gamble ? gambleLabel(row) : incomeLabel(row ? row.income : 0)));
    if (!gamble && row && row.income) body.append(el("span", "gg-card-line gg-card-dim", gambleLabel(row)));
    face.append(top, body);
    return face;
  }

  function maskButtons(label) {
    const mask = el("div", "gg-mask");
    const buy = el("button", "gg-mask-buy", label);
    buy.type = "button";
    buy.dataset.ggConfirm = "buy";
    buy.dataset.gamblerGambleExplain = "confirm_buy";
    const cancel = el("button", "gg-mask-cancel", "Cancel");
    cancel.type = "button";
    cancel.dataset.ggConfirm = "cancel";
    cancel.dataset.gamblerGambleExplain = "confirm_cancel";
    mask.append(buy, cancel);
    return mask;
  }

  function renderMarketCard(number) {
    const row = spec(number);
    const stock = view.market[String(number)] || 0;
    const wrap = el("div", "gg-card-wrap");
    const card = el("div", `gg-card gg-market-card ${stock ? "" : "is-sold-out"}`);
    const head = el("div", "gg-card-head");
    head.append(el("strong", "gg-card-number", String(number)), el("span", "gg-card-stock", `×${stock}`));
    const body = el("div", "gg-card-body");
    body.append(el("span", "gg-card-line", incomeLabel(row.income)));
    body.append(el("span", "gg-card-line", gambleLabel(row)));
    const foot = el("div", "gg-card-foot");
    foot.append(el("span", "gg-card-cost", `💰 ${row.cost}`));
    if (row.bonus_luck != null) foot.append(el("span", "gg-card-bonus", `🍀 ${row.bonus_luck > 0 ? "+" : ""}${row.bonus_luck}`));
    card.append(head, body, foot);
    const draftAction = { type: "draft_pick", number };
    const recruitAction = { type: "recruit", number };
    const selectable = legal(draftAction) || legal(recruitAction);
    const selected = selection && selection.kind === "market" && selection.number === number;
    tip(card, `Market(🎲) ${number}: normal income ${row.income}, gamble income ${row.instant_win_on_gamble_win ? "instant win" : row.gamble_income}, cost ${row.cost}${row.bonus_luck != null ? `, bonus luck ${row.bonus_luck}` : ""}, ${stock} left.`, "card_market");
    if (selectable) {
      card.classList.add("is-selectable");
      card.dataset.ggSelect = "market";
      card.dataset.ggNumber = String(number);
    }
    if (selected) {
      card.classList.add("is-selected");
      card.append(maskButtons(legal(draftAction) ? "Draft" : "Recruit"));
    }
    wrap.append(card);
    return wrap;
  }

  function renderPlayed() {
    const container = byId("Played");
    container.replaceChildren();
    for (const pid of roundOrder()) {
      const row = player(pid);
      const slot = el("div", `gg-played-slot ${seatClass(pid)}`);
      const name = el("span", "gg-played-name", `${marker(pid)} ${row.name}`);
      slot.append(name);
      let card;
      if (!row.has_played) {
        card = el("div", "gg-card gg-luck-card is-empty", "—");
        tip(card, `${row.name} has not played a luck card(🍀) yet.`, "card_played");
      } else if (row.played == null) {
        card = el("div", "gg-card gg-luck-card is-hidden", "?");
        tip(card, `${row.name} played a face-down luck card(🍀). Only that player can see it until the reveal.`, "card_played");
      } else {
        card = luckCard(row.played);
        tip(card, `${row.name} played luck card(🍀) ${row.played}${row.face_up ? " face up as the dealer" : ""}.`, "card_played");
      }
      slot.append(card);
      container.append(slot);
    }
  }

  function renderYou() {
    const own = player(view.you);
    byId("YouTitle").textContent = own ? `${marker(view.you)} ${own.name}` : "Spectating";
    byId("Chips").textContent = own ? `💰 ${own.chips}` : "💰 —";
    const hand = byId("Hand");
    hand.replaceChildren();
    const ownGamblers = byId("OwnGamblers");
    ownGamblers.replaceChildren();
    if (!own) {
      hand.append(el("span", "gg-empty", "Spectating"));
      ownGamblers.append(el("span", "gg-empty", "—"));
      return;
    }
    for (const value of own.luck || []) {
      const card = luckCard(value, { tip: `Your luck card(🍀) ${value}. Play one card each round and take it back at the end.` });
      card.dataset.gamblerGambleExplain = "card_luck";
      const action = { type: "play_card", value };
      if (legal(action)) {
        card.classList.add("is-selectable");
        card.dataset.ggSelect = "hand";
        card.dataset.ggValue = String(value);
        if (selection && selection.kind === "hand" && selection.value === value) {
          card.classList.add("is-selected");
          card.append(maskButtons("Play"));
        }
      }
      hand.append(card);
    }
    if (!own.gamblers.length) ownGamblers.append(el("span", "gg-empty", "No gamblers yet"));
    for (const item of own.gamblers) {
      const wrap = el("div", "gg-card-wrap");
      const card = gamblerFace(item.number, item.gamble);
      tip(card, `Your gambler(🎲) ${item.number}${item.gamble ? " in gamble mode(🔥)" : ""}.`, "card_gambler");
      const action = { type: "flip", card_id: item.id };
      if (legal(action)) {
        card.classList.add("is-selectable");
        card.dataset.ggSelect = "own";
        card.dataset.ggCardId = String(item.id);
        if (selection && selection.kind === "own" && selection.cardId === item.id) {
          card.classList.add("is-selected");
          card.append(maskButtons("Flip"));
        }
      }
      wrap.append(card);
      ownGamblers.append(wrap);
    }
  }

  function actionButton(id, label, sub, action, explainKey) {
    const button = el("button", "gg-action-btn");
    button.type = "button";
    button.id = id;
    button.append(el("strong", "", label), el("span", "", sub));
    button.dataset.gamblerGambleExplain = explainKey;
    button.disabled = !can(action);
    button.addEventListener("click", () => dispatch(action));
    return button;
  }

  function renderActions() {
    const container = byId("Actions");
    container.replaceChildren();
    if (!view) return;
    const yourTurn = view.current_turn === view.you;
    document.getElementById("roomControlsPanel")?.classList.toggle("gambler-gamble-turn", Boolean(yourTurn && socket.connected));
    if (view.phase === "raise" && yourTurn) {
      container.append(
        actionButton("gamblerGambleRaisePlus", "Raise +1", "Pay 1 💰", { type: "raise", delta: 1 }, "raise_plus"),
        actionButton("gamblerGambleRaiseMinus", "Raise -1", "Pay 1 💰", { type: "raise", delta: -1 }, "raise_minus"),
        actionButton("gamblerGambleRaiseSkip", "No raise", "Reveal now", { type: "skip_raise" }, "raise_skip"));
      return;
    }
    if (view.phase === "round_result") {
      const ready = view.result_ready.includes(view.you);
      const row = el("div", "gg-confirm-row");
      row.append(actionButton("gamblerGambleContinue", ready ? "Ready ✓" : "Continue",
        `${view.result_ready.length} / ${view.players.length} confirmed`, { type: "confirm_result" }, "continue"));
      container.append(row);
      return;
    }
    if (view.phase === "recruit" && yourTurn) {
      container.append(actionButton("gamblerGamblePass", "Pass", "No recruit and no flip", { type: "pass_recruit" }, "pass"));
    }
  }

  function renderResult() {
    const box = byId("Result");
    const result = view.result;
    box.replaceChildren();
    if (!result) {
      box.classList.add("hidden");
      return;
    }
    box.append(el("p", "gg-result-title", `Round ${result.round_number} result`));
    // The total line above already reports the total, so the box only lists changes.
    for (const win of result.wins) {
      const effect = win.effect === "income" ? `+${win.income} 💰`
        : win.effect === "gamble_income" ? `+${win.income} 💰 and flips back to normal`
        : win.effect === "flip" ? "flips to gamble mode 🔥"
        : "instant win 🏆";
      box.append(el("p", "gg-result-line", `${marker(win.player_id)} ${playerName(win.player_id)} · gambler ${win.number}${win.gamble ? " 🔥" : ""} · ${effect}`));
    }
    for (const [pid, amount] of Object.entries(result.penalty)) {
      if (amount) box.append(el("p", "gg-result-line is-bad", `${marker(pid)} ${playerName(pid)} pays ${amount} 💰 into the risk pool 🎰`));
    }
    const shares = Object.entries(result.risk_share);
    if (shares.length) {
      box.append(el("p", "gg-result-line", `Risk pool split: +${shares[0][1]} 💰 for everyone, ${result.risk_pool_after} 💰 stays`));
    }
    if (view.game_over) {
      const names = view.winner_ids.map(id => `${marker(id)} ${playerName(id)}`).join(" & ");
      const reason = view.end_reason === "instant_win" ? "a gamble mode 4 or 8 won" : "the richest player reached the target";
      box.append(el("p", "gg-result-line is-win", `🏆 ${names} ${view.winner_ids.length > 1 ? "win" : "wins"} because ${reason}.`));
    }
    box.classList.toggle("hidden", box.childElementCount === 0);
  }

  function renderTotal() {
    const node = byId("Total");
    if (view.revealed && view.result) {
      const raised = view.result.raise_delta ? ` · dealer ${view.result.raise_delta > 0 ? "+1" : "−1"}` : "";
      node.textContent = `Total ${view.result.total}${raised}${view.result.winning_number == null ? " · nobody holds it" : ` · hits ${view.result.winning_number}`}`;
      return;
    }
    const visible = view.players.reduce((sum, row) => sum + (row.played == null ? 0 : row.played), 0);
    const hidden = view.players.filter(row => row.has_played && row.played == null).length;
    node.textContent = `Visible ${visible} · ${hidden} hidden`;
  }

  function renderMarket() {
    const container = byId("Market");
    container.replaceChildren();
    const numbers = Object.keys(view.catalog.gamblers).map(Number).sort((a, b) => a - b);
    for (const number of numbers) container.append(renderMarketCard(number));
    const note = byId("MarketNote");
    const own = player(view.you);
    if (view.phase === "draft") {
      note.textContent = view.current_turn === view.you
        ? `Your pick ${(own?.draft_picks.length || 0) + 1} of ${view.catalog.draft_picks}: two different numbers`
        : "Draft in progress";
    } else if (view.phase === "recruit") {
      note.textContent = view.current_turn === view.you
        ? "Recruit one, flip one of yours, or pass"
        : "Waiting for the recruit turn";
    } else {
      note.textContent = "Sold out numbers never restock";
    }
  }

  function renderPlayers() {
    const container = byId("Players");
    const previous = container.scrollTop;
    container.replaceChildren();
    const order = view.game_over
      ? [...view.turn_order].sort((left, right) => player(right).chips - player(left).chips
        || player(left).gamblers.length - player(right).gamblers.length)
      : view.turn_order;
    for (const pid of order) {
      const row = player(pid);
      const card = el("article", `gg-player ${seatClass(pid)}${pid === view.current_turn ? " is-current" : ""}${pid === view.you ? " is-you" : ""}${view.winner_ids.includes(pid) ? " is-winner" : ""}`);
      card.dataset.playerId = pid;
      card.dataset.gamblerGambleExplain = "player_row";
      const head = el("div", "gg-player-head");
      head.append(tip(el("strong", "gg-player-name", `${marker(pid)} ${row.name}`), `${row.name}${row.is_bot ? " · bot" : ""}`, "player_row"));
      const badges = el("div", "gg-badges");
      if (pid === view.you) badges.append(el("span", "", "You"));
      if (row.is_bot) badges.append(el("span", "", "Bot"));
      if (pid === view.start_player) badges.append(tip(el("span", "", "🎩"), `${row.name} is the dealer(🎩) this round.`, "dealer"));
      if (pid === view.current_turn) badges.append(el("span", "gg-turn-badge", "Turn"));
      if (view.winner_ids.includes(pid)) badges.append(tip(el("span", "", "🏆"), "Winner(🏆)", "winner"));
      head.append(badges);
      const stats = el("div", "gg-player-stats");
      stats.append(tip(el("span", "", `💰 ${row.chips}`), `${row.name} holds ${row.chips} chips(💰).`, "chips"));
      stats.append(tip(el("span", "", `🍀 ${row.luck_count}`), `${row.name} holds ${row.luck_count} luck cards(🍀).`, "hand"));
      const gamblers = el("div", "gg-player-gamblers");
      if (!row.gamblers.length) gamblers.append(el("span", "gg-empty", "No gamblers"));
      for (const item of row.gamblers) {
        const chip = el("span", `gg-mini${item.gamble ? " is-gamble" : ""}`, `${item.number}${item.gamble ? "🔥" : ""}`);
        tip(chip, `${row.name} gambler(🎲) ${item.number}${item.gamble ? " in gamble mode(🔥)" : ""}.`, "card_gambler");
        gamblers.append(chip);
      }
      card.append(head, stats, gamblers);
      container.append(card);
    }
    container.scrollTop = previous;
  }

  function describeRow(row) {
    const name = row.player_id ? `${marker(row.player_id)} ${playerName(row.player_id)}` : "";
    switch (row.type) {
      case "draft_pick": return `${name} drafted gambler ${row.number}.`;
      case "play_card": return row.value == null ? `${name} played a luck card face down.` : `${name} played luck card ${row.value}.`;
      case "raise": return `${name} raised ${row.delta > 0 ? "+1" : "-1"} for 1 💰.`;
      case "skip_raise": return `${name} did not raise.`;
      case "settle": return row.winning_number == null
        ? `Reveal: total ${row.total}, nobody wins.`
        : `Reveal: total ${row.total}, winning number ${row.winning_number}.`;
      case "confirm_result": return `${name} confirmed the round.`;
      case "recruit": return `${name} recruited gambler ${row.number} for ${row.cost} 💰${row.bonus_luck == null ? "" : ` and took luck card ${row.bonus_luck}`}.`;
      case "flip": return `${name} flipped gambler ${row.number} to gamble mode.`;
      case "pass_recruit": return `${name} passed.`;
      default: return row.type;
    }
  }

  function renderLog() {
    const list = byId("Log");
    const previous = list.scrollTop;
    list.replaceChildren();
    const rows = [...view.history].reverse();
    byId("LogCount").textContent = rows.length ? `(${rows.length})` : "";
    if (!rows.length) list.append(el("li", "", "No activity yet."));
    for (const row of rows) list.append(el("li", "", describeRow(row)));
    list.scrollTop = previous;
  }

  function statusText() {
    const turn = view.current_turn;
    const waiting = turn ? `Waiting for ${marker(turn)} ${playerName(turn)}` : "";
    if (view.phase === "game_over") return `Game over · 🏆 ${view.winner_ids.map(playerName).join(" & ")}`;
    if (!socket.connected) return "Connection lost. Use Reconnect to rejoin.";
    if (pending) return "Sending your move…";
    if (view.phase === "draft") return turn === view.you ? "Your pick: choose a gambler from 1, 2 or 3" : `${waiting} to draft`;
    if (view.phase === "play") return turn === view.you ? "Your turn: play one luck card" : `${waiting} to play a luck card`;
    if (view.phase === "raise") return turn === view.you ? "Dealer raise: +1, -1 or no raise" : `${waiting} to raise or pass`;
    if (view.phase === "round_result") return view.result_ready.includes(view.you)
      ? "Waiting for everyone to confirm"
      : "Round settled: confirm to continue";
    if (view.phase === "recruit") return turn === view.you ? "Your turn: recruit, flip or pass · a flip counts from the next round" : `${waiting} to recruit, flip or pass`;
    return "";
  }

  function render() {
    if (!view) return;
    const yourTurn = view.current_turn === view.you;
    panel.classList.toggle("is-your-turn", Boolean(yourTurn));
    panel.classList.toggle("is-over", Boolean(view.game_over));
    panel.classList.toggle("is-spectator", !player(view.you));
    const status = byId("Status");
    status.textContent = statusText();
    status.dataset.ggTip = status.textContent;
    byId("Round").textContent = `Round ${view.round_number}`;
    byId("Dealer").textContent = `🎩 ${playerName(view.start_player)}`;
    byId("Pool").textContent = `🎰 ${view.risk_pool}`;
    const raiseTag = byId("Raise");
    const raiseDelta = view.raise_delta;
    raiseTag.classList.toggle("hidden", raiseDelta == null);
    raiseTag.textContent = raiseDelta == null ? "" : `Raise ${raiseDelta > 0 ? "+1" : "−1"}`;
    byId("PlayersNote").textContent = view.game_over ? "Final standings · richest first" : "Chips and gamblers are public";
    renderPlayed();
    renderTotal();
    renderResult();
    renderYou();
    renderActions();
    renderMarket();
    renderPlayers();
    renderLog();
  }

  function unknownPool() {
    const pool = {};
    for (const [value, count] of Object.entries(view.catalog.luck_counts || {})) pool[Number(value)] = Number(count);
    for (const [value, count] of Object.entries(view.luck_supply || {})) pool[Number(value)] = (pool[Number(value)] || 0) - Number(count);
    for (const value of view.your_luck || []) pool[value] = (pool[value] || 0) - 1;
    for (const row of view.players) if (row.played != null) pool[row.played] = (pool[row.played] || 0) - 1;
    const result = {};
    for (const [value, count] of Object.entries(pool)) if (count > 0) result[Number(value)] = count;
    return result;
  }

  function sumDistribution(pool, draws) {
    const cards = [];
    for (const value of Object.keys(pool).map(Number).sort((a, b) => a - b)) {
      for (let index = 0; index < pool[value]; index += 1) cards.push(value);
    }
    if (draws <= 0 || !cards.length) return new Map([[0, 1]]);
    let dp = new Map([["0:0", 1]]);
    for (const card of cards) {
      const next = new Map(dp);
      for (const [key, weight] of dp) {
        const [used, sum] = key.split(":").map(Number);
        if (used >= draws) continue;
        const nextKey = `${used + 1}:${sum + card}`;
        next.set(nextKey, (next.get(nextKey) || 0) + weight);
      }
      dp = next;
    }
    const picked = new Map();
    let total = 0;
    for (const [key, weight] of dp) {
      const [used, sum] = key.split(":").map(Number);
      if (used !== draws) continue;
      picked.set(sum, weight);
      total += weight;
    }
    const result = new Map();
    for (const [sum, weight] of picked) result.set(sum, weight / (total || 1));
    return result;
  }

  function scoreOption(base, hidden) {
    const own = player(view.you);
    const mine = new Set((own?.gamblers || []).map(card => card.number));
    const table = new Set();
    for (const row of view.players) for (const card of row.gamblers) table.add(card.number);
    let hit = 0;
    let bust = 0;
    let instant = 0;
    for (const [sum, weight] of sumDistribution(unknownPool(), hidden)) {
      const total = base + sum;
      if (mine.has(total)) {
        hit += weight;
        const row = spec(total);
        if (row?.instant_win_on_gamble_win && (own.gamblers || []).some(card => card.number === total && card.gamble)) instant += weight;
      } else if (!table.has(total)) {
        bust += weight;
      }
    }
    return { hit, bust, instant };
  }

  function percent(value) { return `${Math.round(value * 100)}%`; }

  function buildHints(language) {
    const english = language === "en";
    const items = [];
    const own = player(view.you);
    const visibleBase = view.players.reduce((sum, row) => sum + (row.player_id === view.you || row.played == null ? 0 : row.played), 0);
    const hidden = view.players.filter(row => row.player_id !== view.you && row.played == null).length;
    if (view.phase === "draft") {
      const options = view.legal_actions.filter(action => action.type === "draft_pick")
        .map(action => ({ action, row: spec(action.number) }))
        .sort((left, right) => (right.row.income + 0.4 * right.row.gamble_income) - (left.row.income + 0.4 * left.row.gamble_income));
      options.forEach((option, index) => {
        items.push({
          priority: index + 1,
          title: english ? `Take gambler ${option.action.number}` : `选 ${option.action.number} 号赌徒牌`,
          reasons: [english
            ? `It costs ${option.row.cost} 💰 and pays ${option.row.income} per win${option.row.instant_win_on_gamble_win ? ", or wins the game at once in gamble mode" : `, or ${option.row.gamble_income} in gamble mode`}.`
            : `花 ${option.row.cost} 💰，中奖得 ${option.row.income}${option.row.instant_win_on_gamble_win ? "，豪赌模式中奖直接获胜" : `，豪赌模式得 ${option.row.gamble_income}`}。`]
        });
      });
      return items;
    }
    if (view.phase === "play") {
      const options = view.legal_actions.filter(action => action.type === "play_card").map(action => {
        const score = scoreOption(visibleBase + action.value, hidden);
        return { action, score };
      }).sort((left, right) => (right.score.hit - right.score.bust) - (left.score.hit - left.score.bust));
      options.forEach((option, index) => {
        items.push({
          priority: index + 1,
          title: english ? `Play luck card ${option.action.value}` : `打出运势牌 ${option.action.value}`,
          reasons: [english
            ? `${percent(option.score.hit)} of the hidden cards land on a number you hold, ${percent(option.score.bust)} leave nobody winning.`
            : `暗牌里约 ${percent(option.score.hit)} 落在你的号码上，约 ${percent(option.score.bust)} 无人中奖。`]
        });
      });
      return items;
    }
    if (view.phase === "raise") {
      const options = [{ action: { type: "skip_raise" }, delta: 0 }]
        .concat(view.legal_actions.filter(action => action.type === "raise").map(action => ({ action, delta: action.delta })))
        .map(option => ({ ...option, score: scoreOption(visibleBase + option.delta, hidden) }))
        .sort((left, right) => (right.score.hit - right.score.bust) - (left.score.hit - left.score.bust));
      options.forEach((option, index) => {
        const label = option.delta === 0 ? (english ? "No raise" : "不加注")
          : option.delta > 0 ? (english ? "Raise +1" : "加注加一") : (english ? "Raise -1" : "加注减一");
        items.push({
          priority: index + 1,
          title: label,
          reasons: [english
            ? `${percent(option.score.hit)} of the hidden cards land on a number you hold${option.delta === 0 ? ", and you keep your chip" : ", but the chip is spent for good"}.`
            : `暗牌里约 ${percent(option.score.hit)} 落在你的号码上${option.delta === 0 ? "，而且不用花钱" : "，但筹码付出去就拿不回"}。`]
        });
      });
      return items;
    }
    if (view.phase === "round_result") {
      items.push({
        priority: 1,
        title: english ? "Confirm the round" : "确认本轮结算",
        reasons: [english ? "Recruiting starts once everyone has confirmed." : "所有人确认后才开始招募。"]
      });
      return items;
    }
    if (view.phase === "recruit") {
      const options = view.legal_actions.map(action => {
        if (action.type === "recruit") {
          const row = spec(action.number);
          const score = row.instant_win_on_gamble_win
            ? 7 - 1.1 * row.cost
            : row.income + 0.45 * (row.instant_win_on_gamble_win ? 0 : row.gamble_income) - 1.1 * row.cost;
          return { action, score, text: english
            ? `Recruit gambler ${action.number} for ${row.cost} 💰`
            : `花 ${row.cost} 💰 招募 ${action.number} 号赌徒牌`,
            why: english
              ? `It pays ${row.income} per win${row.instant_win_on_gamble_win ? ", or wins the game at once in gamble mode" : `, or ${row.gamble_income} in gamble mode`}${row.bonus_luck == null ? "" : `, and comes with a ${row.bonus_luck} luck card`}.`
              : `中奖得 ${row.income}${row.instant_win_on_gamble_win ? "，豪赌模式中奖直接获胜" : `，豪赌模式得 ${row.gamble_income}`}${row.bonus_luck == null ? "" : `，另送一张 ${row.bonus_luck} 运势牌`}。` };
        }
        if (action.type === "flip") {
          const card = (own?.gamblers || []).find(item => item.id === action.card_id);
          const row = card ? spec(card.number) : null;
          const score = !row ? 0 : row.instant_win_on_gamble_win ? 12 : row.flip_on_normal_win ? row.gamble_income - 1 : 0.6 * (row.gamble_income - row.income);
          return { action, score, text: english ? `Flip gambler ${card?.number} to gamble mode` : `把 ${card?.number} 号赌徒牌翻到豪赌模式`,
            why: english
              ? `After the flip it pays ${row?.instant_win_on_gamble_win ? "an instant win" : row?.gamble_income} the next time it wins, not for the round already settled.`
              : `翻面后下一次命中得 ${row?.instant_win_on_gamble_win ? "直接获胜" : row?.gamble_income}，已经结算的那一轮不受影响。` };
        }
        return { action, score: 0, text: english ? "Pass this round" : "本轮跳过",
          why: english ? "You keep your chips and nothing changes." : "不花钱，牌面也不变。" };
      }).sort((left, right) => right.score - left.score);
      options.slice(0, 4).forEach((option, index) => {
        items.push({ priority: index + 1, title: option.text, reasons: [option.why] });
      });
      return items;
    }
    items.push({
      priority: 1,
      title: english ? "Game over" : "本局结束",
      reasons: [english ? "Use Play Again in Room Control." : "在 Room Control 里选择 Play Again。"]
    });
    return items;
  }

  const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
    gameId: "gambler_gamble",
    button: byId("HintBtn"),
    onOpen: () => { explainWidget?.exit(); hideTip(); },
    render: (language) => {
      const container = el("div", "");
      if (!view) {
        container.append(el("p", "", language === "en" ? "The game has not started yet." : "游戏还没有开始。"));
        return container.innerHTML;
      }
      const list = el("ol", "gg-hint-list");
      for (const item of buildHints(language)) {
        const node = el("li", "gg-hint-item");
        node.dataset.ggHintPriority = String(item.priority);
        node.append(el("h3", "", item.title));
        const reasons = el("ul", "");
        for (const reason of item.reasons) reasons.append(el("li", "", reason));
        node.append(reasons);
        list.append(node);
      }
      container.append(list);
      return container.innerHTML;
    },
  }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

  function clearSelection() {
    if (!selection) return;
    selection = null;
    render();
  }

  function selectFromNode(node) {
    const kind = node.dataset.ggSelect;
    const action = kind === "market"
      ? (legal({ type: "draft_pick", number: Number(node.dataset.ggNumber) })
        ? { type: "draft_pick", number: Number(node.dataset.ggNumber) }
        : { type: "recruit", number: Number(node.dataset.ggNumber) })
      : kind === "hand" ? { type: "play_card", value: Number(node.dataset.ggValue) }
      : { type: "flip", card_id: Number(node.dataset.ggCardId) };
    if (!legal(action)) return;
    const next = kind === "market" ? { kind, number: action.number }
      : kind === "hand" ? { kind, value: action.value }
      : { kind, cardId: action.card_id };
    selection = selection && JSON.stringify(selection) === JSON.stringify(next) ? null : next;
    render();
  }

  panel.addEventListener("click", event => {
    const confirm = event.target.closest("[data-gg-confirm]");
    if (confirm) {
      if (confirm.dataset.ggConfirm === "cancel") { clearSelection(); return; }
      if (!selection) return;
      const action = selection.kind === "market"
        ? (legal({ type: "draft_pick", number: selection.number })
          ? { type: "draft_pick", number: selection.number }
          : { type: "recruit", number: selection.number })
        : selection.kind === "hand" ? { type: "play_card", value: selection.value }
        : { type: "flip", card_id: selection.cardId };
      dispatch(action);
      return;
    }
    const selectable = event.target.closest("[data-gg-select]");
    if (selectable) { selectFromNode(selectable); return; }
    const tipped = event.target.closest("[data-gg-tip]");
    if (tipped) showTip(tipped, true); else hideTip();
    if (!event.target.closest("button, .gg-card, details, a")) clearSelection();
  });
  panel.addEventListener("pointerover", event => {
    if (event.pointerType === "mouse") showTip(event.target.closest("[data-gg-tip]"));
  });
  panel.addEventListener("pointerout", event => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("focusin", event => { showTip(event.target.closest("[data-gg-tip]")); });
  panel.addEventListener("focusout", hideTip);
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || panel.classList.contains("hidden")) return;
    explainWidget?.exit();
    hideTip();
    if (!hintWidget.isOpen()) clearSelection();
  }, true);

  function clearState() {
    view = null;
    pending = false;
    selection = null;
    renderSignature = null;
    clearTimeout(pendingTimer);
    explainWidget?.exit();
    hideTip();
    hintWidget.close();
    ["Played", "Hand", "OwnGamblers", "Market", "Players", "Log", "Actions", "Result"].forEach(suffix => byId(suffix).replaceChildren());
    byId("Result").classList.add("hidden");
    byId("Status").textContent = "Waiting to start";
    byId("Round").textContent = "Round —";
    byId("Dealer").textContent = "🎩 —";
    byId("Pool").textContent = "🎰 0";
    byId("Total").textContent = "Total —";
    byId("Chips").textContent = "💰 —";
    byId("YouTitle").textContent = "You";
    byId("LogCount").textContent = "";
    byId("LogBox").open = false;
    panel.classList.remove("is-your-turn", "is-over", "is-spectator");
    document.getElementById("roomControlsPanel")?.classList.remove("gambler-gamble-turn");
  }

  window.renderGamblerGambleGameState = data => {
    if (data?.view?.game_id !== "gambler_gamble" || currentGameType !== "gambler_gamble") return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const signature = JSON.stringify([data.room_id, data.state_version, data.view.phase, data.view.round_number, data.view.you]);
    if (signature !== renderSignature) {
      pending = false;
      clearTimeout(pendingTimer);
      hideTip();
    }
    renderSignature = signature;
    view = data.view;
    render();
    hintWidget.refresh();
  };
  window.clearGamblerGambleState = clearState;
  window.showGamblerGambleHeaderActions = visible => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
    else if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "gambler_gamble") {
      window.renderGamblerGambleGameState(lastGameStatePayload);
    }
  };

  function sync() {
    socket.on("system:error", () => { pending = false; clearTimeout(pendingTimer); renderActions(); });
    socket.on("disconnect", () => { pending = false; clearTimeout(pendingTimer); renderActions(); hideTip(); });
    socket.on("connect", renderActions);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "gambler_gamble") {
      window.renderGamblerGambleGameState(lastGameStatePayload);
    }
  }

  initGamblerGambleHelpExplain();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
