// --- Help & Explain (designs/task40.md, designs/task185.md) -------------
const SKULL_KING_HELP_CONFIG = {
  gameId: 'skull_king',
  title: { zh: '骷髅王 · Skull King', en: 'Skull King' },
  basic: {
    win: {
      zh: '全部轮次结束后，累计总分(🏆)最高的玩家获胜，并列时一起获胜。',
      en: 'Once every round is scored the player with the highest total (🏆) wins, and tied players share the win.'
    },
    turn: {
      zh: '每轮先看手牌，秘密叫墩(🎯)报出你打算赢几墩。之后每墩轮到你时打出一张牌，这一墩里牌最强的人赢下它。',
      en: 'Each round starts with your hand and a secret bid (🎯) for how many tricks you plan to win. After that, on every trick, you play one card when it is your turn and the strongest card takes the trick.'
    },
    key: {
      zh: '只有赢得的墩数和你叫的数字一模一样才能得分，所以这个游戏比的是猜准自己，而不是赢得多。',
      en: 'You score only when your tricks match your bid exactly, so the game is about predicting yourself correctly rather than winning as much as possible.'
    }
  },
  sections: [
    {
      id: 'quickstart',
      label: { zh: '上手流程', en: 'Quick start' },
      html: {
        zh: `<h3>一轮只有四步</h3>
<ol>
<li>看手牌。发牌后先别急着点，数一数哪几张大概率能赢。</li>
<li>叫墩(🎯)。点一个数字，再点 Confirm Bid，报出这一轮你打算赢几墩。所有人锁定后同时公开。</li>
<li>出牌。轮到你时点一张手牌，再点 Play Card。每人出一张就是一墩，牌最大的人赢下这一墩。</li>
<li>确认。每墩结束点 Next Trick，每轮结束点 Next Round，最后一局结束点 Confirm Results。全桌都点了才继续。</li>
</ol>
<h3>第 1 步和第 2 步：看牌和叫墩</h3>
<p>叫墩的范围是 0 到本轮手牌数，锁定后不能改，所以先看清手牌再点数字。</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-bidding.png?v=1' width='382' height='477' alt='手机版叫墩界面，标出了手牌、叫墩数字、Confirm Bid 和锁定进度'></figure>
<ol class='sk-help-legend'>
<li><b>你的手牌</b>。黑海盗旗 Trump(🏴‍☠️)、数字大的牌和海盗 Pirate(⚔️)这类角色牌更容易赢墩。</li>
<li><b>叫墩数字</b>。点一下选中，确认之前可以改。</li>
<li><b>Confirm Bid</b>。按下才算锁定。</li>
<li><b>锁定进度</b>。显示已经有几个人交了自己的叫墩。</li>
</ol>
<h3>第 3 步：出牌</h3>
<p>轮到你时状态栏会显示 Your turn。变灰的牌这一墩不能出，通常是因为规则要求你先出首引花色。</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-play.png?v=1' width='382' height='574' alt='手机版出牌界面，标出了本墩出牌、首引花色、目标、手牌确认层和 Play Card'></figure>
<ol class='sk-help-legend'>
<li><b>On deck</b>。这一墩每个人打出的牌，下面是他们的叫墩进度。</li>
<li><b>Lead</b>。本墩的首引花色。你手里有这一色的数字牌就必须先出这一色。</li>
<li><b>Target</b>。这里显示你的目标(🎯)，也就是已赢墩数和叫墩数。赢到这个数就停手，多赢也要扣分。</li>
<li><b>确认层</b>。点一张手牌后出现，里面写着这张牌的名字。</li>
<li><b>Play Card</b>。确认打出。点 Cancel、点空白处或按 Esc 都可以取消。</li>
</ol>
<h3>第 4 步：确认</h3>
<p>每墩结束牌桌会停下来，让大家看清这一墩的结果。</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-review.png?v=1' width='382' height='371' alt='手机版墩末界面，标出了本墩出牌、结果、Next Trick 和确认进度'></figure>
<ol class='sk-help-legend'>
<li><b>本墩的牌</b>。金框标出赢下这一墩的人。</li>
<li><b>本墩结果</b>。谁赢了这一墩，以及这一墩有没有奖励 Bonus(✨)。</li>
<li><b>Next Trick</b>。看完点它。</li>
<li><b>确认进度</b>。全桌都点了才发下一墩。</li>
</ol>
<h3>新手最容易错的三件事</h3>
<ul>
<li>赢多了也扣分。叫 2 墩赢 3 墩一样算没叫准，要学会在赢够之后躲墩。</li>
<li>变灰的牌不是坏了。规则要求你先出首引花色，所以别的数字牌这一墩不能出。</li>
<li>逃跑 Escape(🏳️)不是废牌。已经赢够又不想赢这一墩时，它是最安全的牌。</li>
</ul>`,
        en: `<h3>A round has four steps</h3>
<ol>
<li>Read your hand. Do not tap yet. Count the cards that are likely to win a trick.</li>
<li>Bid (🎯). Tap a number and then Confirm Bid to say how many tricks you plan to win this round. Every bid is revealed once all players have locked in.</li>
<li>Play. On your turn tap a card in your hand and then Play Card. One card from each player makes a trick, and the strongest card takes it.</li>
<li>Confirm. Press Next Trick after each trick, Next Round after each round and Confirm Results at the end. Play continues only when everyone has pressed it.</li>
</ol>
<h3>Steps 1 and 2: read your hand and bid</h3>
<p>A bid runs from zero up to the number of cards you hold and cannot change once locked, so look at your hand before you tap a number.</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-bidding.png?v=1' width='382' height='477' alt='The phone layout while bidding, with the hand, bid numbers, Confirm Bid and the lock counter marked'></figure>
<ol class='sk-help-legend'>
<li><b>Your hand</b>. Trump (🏴‍☠️), high numbers and characters such as a Pirate (⚔️) are the cards most likely to win tricks.</li>
<li><b>Bid numbers</b>. Tap one to select it. You can change it until you confirm.</li>
<li><b>Confirm Bid</b>. The bid is only locked once you press this.</li>
<li><b>Lock counter</b>. It shows how many players have submitted a bid.</li>
</ol>
<h3>Step 3: play a card</h3>
<p>When it is your turn the status bar says Your turn. A greyed card cannot be played in this trick, usually because the rules make you follow the led suit.</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-play.png?v=1' width='382' height='574' alt='The phone layout while playing, with the table, lead suit, target, confirmation layer and Play Card marked'></figure>
<ol class='sk-help-legend'>
<li><b>On deck</b>. The cards played in this trick, with each player's bid progress underneath.</li>
<li><b>Lead</b>. The led suit for this trick. If you hold a numbered card of this suit you must play one.</li>
<li><b>Target</b>. Your target (🎯) shows tricks won against your bid. Stop once you reach it, because extra tricks cost points too.</li>
<li><b>Confirmation layer</b>. It appears after you tap a card and shows the name of that card.</li>
<li><b>Play Card</b>. Confirms the card. Cancel, a tap on empty space or Esc all back out.</li>
</ol>
<h3>Step 4: confirm</h3>
<p>After each trick the table pauses so everyone can read the result.</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-review.png?v=1' width='382' height='371' alt='The phone layout after a trick, with the played cards, result, Next Trick and ready counter marked'></figure>
<ol class='sk-help-legend'>
<li><b>The cards of the trick</b>. The gold frame marks the player who won it.</li>
<li><b>Trick result</b>. Who won the trick and whether it carried a Bonus (✨).</li>
<li><b>Next Trick</b>. Press it once you have read the result.</li>
<li><b>Ready counter</b>. The next trick starts only after everyone presses it.</li>
</ol>
<h3>Three common beginner mistakes</h3>
<ul>
<li>Winning too many tricks costs points too. Bidding two and winning three is still a miss, so learn to duck once you have your bid.</li>
<li>A greyed card is not broken. The rules make you follow the led suit, so numbered cards of other suits cannot be played in this trick.</li>
<li>Escape (🏳️) is not a dead card. It is the safest play when you already have your bid and do not want this trick.</li>
</ul>`
      }
    },
    {
      id: 'cards',
      label: { zh: '牌和轮次', en: 'Cards and rounds' },
      html: {
        zh: `<h3>牌组</h3>
<p>牌组共 70 张。</p>
<ul>
<li>数字牌四种花色，各有 1 到 14：绿鹦鹉 Parrot(🦜)、黄宝箱 Treasure(💰)、紫地图 Map(🗺️)、黑海盗旗 Trump(🏴‍☠️)。</li>
<li>角色牌：逃跑 Escape(🏳️) 五张、海盗 Pirate(⚔️) 五张、美人鱼 Mermaid(🧜) 两张、虎女 Tigress(🐯) 一张、骷髅王 Skull King(💀) 一张。</li>
</ul>
<h3>没有角色牌时怎么比</h3>
<p>先看这一墩有没有黑海盗旗(🏴‍☠️)。有的话，黑色牌里数字最大的赢。没有黑牌，就比首引花色里数字最大的那张。其它花色的数字牌再大也赢不了。</p>
<h3>有角色牌时怎么比</h3>
<p>角色牌比所有数字牌都强，彼此之间的胜负见下表。</p>
<table class='sk-help-table'>
<thead><tr><th>牌</th><th>赢过</th><th>输给</th></tr></thead>
<tbody>
<tr><th>骷髅王 Skull King(💀)</th><td>所有数字牌和海盗(⚔️)</td><td>美人鱼(🧜)</td></tr>
<tr><th>海盗 Pirate(⚔️)</th><td>所有数字牌和美人鱼(🧜)</td><td>骷髅王(💀)</td></tr>
<tr><th>美人鱼 Mermaid(🧜)</th><td>所有数字牌。只要同一墩有骷髅王(💀)，美人鱼就赢，哪怕还有海盗(⚔️)</td><td>没有骷髅王时的海盗(⚔️)</td></tr>
<tr><th>逃跑 Escape(🏳️)</th><td>只有全墩都是逃跑时，第一张逃跑赢</td><td>其它所有牌</td></tr>
</tbody>
</table>
<p>同一墩出现多张相同的角色牌时，先出的那张赢。</p>
<h3>轮次</h3>
<p>Standard 是标准模式，一共 10 轮，第几轮就每人发几张牌。8 人局牌不够分，第 9 轮和第 10 轮仍然每人 8 张。</p>
<p>Quick 是官方短局，固定 5 轮，每轮每人 5 张。</p>
<p>每轮都会重新洗全部 70 张牌，没发出去的牌不会公开。</p>`,
        en: `<h3>The deck</h3>
<p>The deck holds seventy cards.</p>
<ul>
<li>Four numbered suits, each running from one to fourteen: Parrot (🦜), Treasure (💰), Map (🗺️) and Trump (🏴‍☠️).</li>
<li>Character cards: five Escapes (🏳️), five Pirates (⚔️), two Mermaids (🧜), one Tigress (🐯) and one Skull King (💀).</li>
</ul>
<h3>Comparing numbered cards</h3>
<p>First check whether any Trump (🏴‍☠️) was played in the trick. If so, the highest black card wins. If not, the highest card of the led suit wins. A high number in another suit never wins.</p>
<h3>Comparing character cards</h3>
<p>Every character card beats every numbered card. The table shows how they compare with each other.</p>
<table class='sk-help-table'>
<thead><tr><th>Card</th><th>Beats</th><th>Loses to</th></tr></thead>
<tbody>
<tr><th>Skull King (💀)</th><td>Every numbered card and every Pirate (⚔️)</td><td>Mermaid (🧜)</td></tr>
<tr><th>Pirate (⚔️)</th><td>Every numbered card and the Mermaid (🧜)</td><td>Skull King (💀)</td></tr>
<tr><th>Mermaid (🧜)</th><td>Every numbered card. A Mermaid also wins any trick that contains the Skull King (💀), even alongside Pirates (⚔️)</td><td>A Pirate (⚔️) when no Skull King is in the trick</td></tr>
<tr><th>Escape (🏳️)</th><td>Only an all-escape trick, where the first escape wins</td><td>Every other card</td></tr>
</tbody>
</table>
<p>When the same character appears several times in a trick, the one played first wins.</p>
<h3>Rounds</h3>
<p>Standard is the full game with ten rounds, and each round deals as many cards as its round number. With eight players the deck runs short, so rounds nine and ten still deal eight cards each.</p>
<p>Quick is the official short game with five rounds of five cards each.</p>
<p>All seventy cards are reshuffled every round, and the undealt cards stay hidden.</p>`
      }
    },
    {
      id: 'bidding',
      label: { zh: '叫墩和出牌', en: 'Bidding and play' },
      html: {
        zh: `<h3>叫墩</h3>
<p>每轮开始时，每个人秘密报出自己打算赢几墩，这个数字就是叫墩(🎯)。范围是 0 到本轮手牌数，锁定后不能改。所有人锁定后同时公开，界面上的锁定(🔒)表示已经提交但还没公开。大家的叫墩加起来不需要等于本轮墩数。</p>
<h3>一墩怎么打</h3>
<p>从领牌的人开始，每个人按顺序打出一张牌，这一组牌就是一墩。一墩里牌最强的人赢下这一墩，并领出下一墩。第一轮的首家随机决定，之后每轮按座位顺延。</p>
<h3>跟色</h3>
<p>本墩第一张数字牌是什么花色，这一墩的首引花色 Lead 就是什么。轮到你时，只要手里有这一色的数字牌，就必须出这一色。没有这一色时，数字牌才可以出别的花色。</p>
<p>角色牌不受跟色限制，随时可以出。即使首引花色已经定下来，后面有人打出角色牌，跟色要求也不会取消。</p>
<p>如果领牌的人打出逃跑 Escape(🏳️)，首引花色由后面第一张不是逃跑的牌决定。如果领牌的人打出角色牌，这一墩不限制花色，谁都可以出任何牌。</p>`,
        en: `<h3>Bidding</h3>
<p>At the start of every round each player secretly says how many tricks they plan to win. That number is the bid (🎯). It runs from zero up to the number of cards dealt and cannot change once locked. Every bid is revealed at the same time after all players lock in, where the lock (🔒) means submitted but still hidden. The bids never have to add up to the number of tricks.</p>
<h3>How a trick works</h3>
<p>Starting with the leader, everyone plays one card in turn. Those cards make one trick. The strongest card wins the trick and leads the next one. The first leader of the opening round is chosen at random, and the lead then moves one seat along each round.</p>
<h3>Following suit</h3>
<p>The suit of the first numbered card in a trick sets the led suit, shown as Lead. On your turn, if you hold a numbered card of that suit you must play one. Only a hand without that suit may play a numbered card of another suit.</p>
<p>Character cards ignore the suit rule and can be played at any time. A character card played later never cancels a suit that is already in force.</p>
<p>If the leader plays an Escape (🏳️), the led suit is set by the first card behind it that is not an escape. If the leader plays a character card, the trick has no suit restriction at all.</p>`
      }
    },
    {
      id: 'specials',
      label: { zh: '特殊牌', en: 'Special cards' },
      html: {
        zh: `<p>角色牌可以随时打出，每张的用处不同。</p>
<ul>
<li>逃跑 Escape(🏳️)。通常必输。适合在已经赢够、这一墩不想赢时打出去躲墩。</li>
<li>海盗 Pirate(⚔️)。赢过所有数字牌和美人鱼 Mermaid(🧜)，只输给骷髅王 Skull King(💀)。</li>
<li>美人鱼 Mermaid(🧜)。赢过所有数字牌，通常输给海盗(⚔️)。只要同一墩出现骷髅王(💀)，美人鱼就赢。</li>
<li>骷髅王 Skull King(💀)。赢过所有数字牌和海盗(⚔️)，只输给美人鱼(🧜)。</li>
<li>虎女 Tigress(🐯)。出牌时由你决定她算海盗(⚔️)还是逃跑(🏳️)，这一墩就按你选的身份处理。</li>
</ul>
<h3>虎女怎么选身份</h3>
<p>点选虎女(🐯)后，确认层会变成两个身份按钮。</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-tigress.png?v=1' width='382' height='334' alt='虎女的身份选择层，标出了选中的虎女、Pirate、Escape 和 Cancel'></figure>
<ol class='sk-help-legend'>
<li><b>你选中的虎女(🐯)</b>。</li>
<li><b>⚔️ Pirate</b>。想用她抢下这一墩时选它。</li>
<li><b>🏳️ Escape</b>。想用她躲开这一墩时选它。</li>
<li><b>Cancel</b>。先不出，换一张牌。</li>
</ol>`,
        en: `<p>Character cards can be played at any time, and each one does a different job.</p>
<ul>
<li>Escape (🏳️) normally loses to everything. It is the card to play when you already have your bid and want to duck this trick.</li>
<li>Pirate (⚔️) beats every numbered card and the Mermaid (🧜) and loses only to the Skull King (💀).</li>
<li>Mermaid (🧜) beats every numbered card and normally loses to a Pirate (⚔️). She wins any trick that contains the Skull King (💀).</li>
<li>Skull King (💀) beats every numbered card and every Pirate (⚔️) and loses only to a Mermaid (🧜).</li>
<li>Tigress (🐯) lets you decide whether she counts as a Pirate (⚔️) or an Escape (🏳️). She behaves as that card for the rest of the trick.</li>
</ul>
<h3>Choosing the Tigress role</h3>
<p>After you tap the Tigress (🐯), the confirmation layer turns into two role buttons.</p>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-tigress.png?v=1' width='382' height='334' alt='The Tigress role layer, with the selected Tigress, Pirate, Escape and Cancel marked'></figure>
<ol class='sk-help-legend'>
<li><b>Your selected Tigress (🐯)</b>.</li>
<li><b>⚔️ Pirate</b>. Choose this when you want her to take the trick.</li>
<li><b>🏳️ Escape</b>. Choose this when you want her to duck it.</li>
<li><b>Cancel</b>. Pick a different card instead.</li>
</ol>`
      }
    },
    {
      id: 'scoring',
      label: { zh: '计分和奖励', en: 'Scoring and bonus' },
      html: {
        zh: `<h3>每轮怎么算分</h3>
<table class='sk-help-table'>
<thead><tr><th>这一轮的结果</th><th>得分</th></tr></thead>
<tbody>
<tr><th>叫 N 墩，刚好赢 N 墩，N 大于 0</th><td>每墩 20 分，一共 20 × N</td></tr>
<tr><th>叫 N 墩，实际赢了 W 墩，W 不等于 N</th><td>每差一墩扣 10 分</td></tr>
<tr><th>叫 0 墩，一墩没赢</th><td>本轮手牌数 × 10 分</td></tr>
<tr><th>叫 0 墩，赢了至少一墩</th><td>扣掉本轮手牌数 × 10 分</td></tr>
</tbody>
</table>
<p>手牌越多，叫 0 的得分和罚分都越大。发 5 张时，叫 0 成功得 50 分，失败扣 50 分。</p>
<h3>奖励 Bonus(✨)</h3>
<p>奖励只有在叫墩准确时才会兑现。赢下一墩的人如果收走了下面的牌，就会记下奖励分。</p>
<table class='sk-help-table'>
<thead><tr><th>赢下一墩时收走的牌</th><th>奖励</th></tr></thead>
<tbody>
<tr><th>鹦鹉(🦜)、宝箱(💰)、地图(🗺️) 的 14</th><td>每张 10 分</td></tr>
<tr><th>海盗旗 Trump(🏴‍☠️) 的 14</th><td>20 分</td></tr>
<tr><th>海盗 Pirate(⚔️) 吃掉的每张美人鱼 Mermaid(🧜)</th><td>每张 20 分</td></tr>
<tr><th>骷髅王 Skull King(💀) 吃掉的每张海盗 Pirate(⚔️)，含海盗身份的虎女 Tigress(🐯)</th><td>每张 30 分</td></tr>
<tr><th>美人鱼 Mermaid(🧜) 吃掉的骷髅王 Skull King(💀)</th><td>40 分</td></tr>
</tbody>
</table>
<p>奖励只算赢下这一墩的人收到的牌，14 的奖励可以叠加。</p>
<h3>轮末界面怎么看</h3>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-scores.png?v=1' width='382' height='644' alt='轮末计分界面，标出了确认条、Next Round 和每人得分'></figure>
<ol class='sk-help-legend'>
<li><b>轮末确认条</b>。写着最后一墩谁赢、几个人已经确认。</li>
<li><b>Next Round</b>。看完得分点它，全桌确认后才发下一轮。</li>
<li><b>每人本轮得分</b>。先看已赢墩数和叫墩数，再看 Exact 或 Missed，最后是基础分、奖励分和累计总分(🏆)。没叫准的人会看到 bonus lost，表示奖励分没拿到。</li>
</ol>`,
        en: `<h3>Scoring a round</h3>
<table class='sk-help-table'>
<thead><tr><th>What happened</th><th>Points</th></tr></thead>
<tbody>
<tr><th>Bid N and won exactly N, with N above zero</th><td>20 points per trick, so 20 × N</td></tr>
<tr><th>Bid N and won W, with W different from N</th><td>Minus 10 points for each trick of difference</td></tr>
<tr><th>Bid zero and won nothing</th><td>Cards dealt this round × 10 points</td></tr>
<tr><th>Bid zero and won at least one trick</th><td>Minus cards dealt this round × 10 points</td></tr>
</tbody>
</table>
<p>The more cards you hold, the bigger a zero bid pays or costs. With five cards, a successful zero bid pays fifty points and a failed one loses fifty.</p>
<h3>Bonus (✨)</h3>
<p>Bonus points are only paid out when your bid was exact. The winner of a trick earns bonus points for the following cards it collects.</p>
<table class='sk-help-table'>
<thead><tr><th>Cards collected by the trick winner</th><th>Bonus</th></tr></thead>
<tbody>
<tr><th>Each fourteen in Parrot (🦜), Treasure (💰) or Map (🗺️)</th><td>10 points</td></tr>
<tr><th>The fourteen of Trump (🏴‍☠️)</th><td>20 points</td></tr>
<tr><th>Each Mermaid (🧜) captured by a Pirate (⚔️)</th><td>20 points</td></tr>
<tr><th>Each Pirate (⚔️) captured by the Skull King (💀), including a Tigress (🐯) played as a pirate</th><td>30 points</td></tr>
<tr><th>The Skull King (💀) captured by a Mermaid (🧜)</th><td>40 points</td></tr>
</tbody>
</table>
<p>Only the player who won the trick collects these cards, and the fourteen bonuses stack.</p>
<h3>Reading the round summary</h3>
<figure class='sk-help-figure'><img src='/static/assets/skull_king/help-scores.png?v=1' width='382' height='644' alt='The round summary, with the review bar, Next Round and each player's score marked'></figure>
<ol class='sk-help-legend'>
<li><b>Round review bar</b>. It names the winner of the last trick and shows how many players have confirmed.</li>
<li><b>Next Round</b>. Press it after reading the scores. The next round is dealt once everyone confirms.</li>
<li><b>Each player's round score</b>. Tricks won against the bid come first, then Exact or Missed, then base points, bonus and the running total (🏆). A player who missed the bid sees bonus lost for any bonus that was not paid.</li>
</ol>`
      }
    },
    {
      id: 'graybeard',
      label: { zh: '双人和灰胡子', en: 'Two players and Graybeard' },
      html: {
        zh: `<p>双人局会额外发一手暗牌给灰胡子 Graybeard(👻)，补上第三个出牌位置。</p>
<p>灰胡子(👻)自动翻开自己牌堆的顶牌，不需要跟色，他的虎女(🐯)固定算逃跑(🏳️)。他不叫墩，也不计总分。</p>
<p>真人领牌时灰胡子第二个出牌。灰胡子赢下一墩后由他领下一墩，其余两人按上一墩的顺序轮转。每一轮的第一墩在两位真人之间交替领牌。</p>
<p>灰胡子是规则里的幽灵席位，和房间里的练习机器人是两回事。</p>`,
        en: `<p>A two player game deals an extra face-down hand to Graybeard (👻) so that a third seat always exists.</p>
<p>Graybeard (👻) flips the top card of his pile automatically, never has to follow suit, and always treats his Tigress (🐯) as an Escape (🏳️). He never bids and never scores.</p>
<p>When a human leads, Graybeard plays second. When Graybeard wins a trick he leads the next one, and the other two seats keep the order from the previous trick. The first trick of each round alternates between the two humans.</p>
<p>Graybeard is a ghost seat from the rules and has nothing to do with the practice bots in the room.</p>`
      }
    },
    {
      id: 'controls',
      label: { zh: '线上操作', en: 'Playing online' },
      html: {
        zh: `<ul>
<li>出牌要先点一张手牌，再点 Play Card。点周围空白或按 Esc 可以取消选牌，不会消耗卡牌。</li>
<li>变灰的牌这一墩不能出。通常是还没轮到你，或者你必须先出首引花色。</li>
<li>每墩结束牌桌会保留，全桌点 Next Trick 才继续。最后一墩结束直接显示本轮计分，全桌点 Next Round 才发下一轮。</li>
<li>断线的玩家不会被自动确认，重连后可以接着打。</li>
<li>全部轮次结束后会显示完整的计分明细，所有人点 Confirm Results 后对局才算完成，结果会一直留在界面上。</li>
</ul>`,
        en: `<ul>
<li>To play a card, tap it in your hand and then press Play Card. Clicking empty space on the panel or pressing Esc clears the selection, and no card is spent.</li>
<li>A greyed out card cannot be played in this trick, usually because it is not your turn or because you must follow the led suit.</li>
<li>The table stays visible after each trick and play resumes only once everyone presses Next Trick. The last trick leads straight into the round scores, and the next round is dealt only after everyone presses Next Round.</li>
<li>Disconnected players are never confirmed automatically and simply continue after reconnecting.</li>
<li>Final standings break down base points, bonuses and totals across the whole game. Everyone presses Confirm Results to finish, and the results stay on screen afterwards.</li>
</ul>`
      }
    }
  ]
};

const SKULL_KING_EXPLAIN = {
  round: {
    zh: "当前是第几轮。每轮重新洗全部 70 张牌，Standard 共 10 轮，每轮发 1 到 10 张，Quick 是 5 轮每轮 5 张。",
    en: "Which round is being played. All seventy cards are reshuffled every round. Standard runs ten rounds dealing one to ten cards, and Quick runs five rounds of five cards."
  },
  trick: {
    zh: "当前是本轮的第几墩。每位玩家依次出一张牌组成一墩，最强牌的玩家赢下这墩并领下一墩。",
    en: "Which trick of the round is being played. Every player contributes one card and the strongest card takes the trick and leads the next one."
  },
  lead: {
    zh: "首引花色。数字牌必须跟这一色，手里没有才能出别的数字牌，特殊牌则随时可以出。",
    en: "The led suit. Numbered cards must follow it and only a hand without it may play another suit, while special cards can be played at any time."
  },
  bid: {
    zh: "叫墩(🎯)。选择你预计本轮能赢的墩数再按 Confirm Bid 锁定，所有人锁定后同时公开，锁定后不能修改。",
    en: "Your bid (🎯). Choose how many tricks you expect to win and press Confirm Bid to lock it. Every bid is revealed together once all are locked and cannot be changed afterwards."
  },
  target: {
    zh: "Won 与 Bid 是已赢墩数和叫墩目标，尽量刚好完成，多赢或少赢都算失败。手牌(🂠)是剩余的牌数。",
    en: "Won and Bid show tricks taken against the bid target. Aim to hit it exactly, since overshooting and undershooting both fail. The hand icon (🂠) counts your remaining cards."
  },
  score: {
    zh: "总分(🏆)。总分只包含已经结算的轮次，正叫准确每墩 20 分，叫 0 成功则得本轮发牌数乘以 10 分。",
    en: "Total score (🏆). Only finished rounds count. An exact positive bid pays twenty per trick and a successful zero bid pays the number of cards dealt times ten."
  },
  bonus: {
    zh: "奖励(✨)。本轮捕获到的待兑现奖励，只有叫墩准确时才真正计入分数。",
    en: "Bonus (✨). The captures waiting to be paid out this round. They only reach your score when your bid turns out exact."
  },
  play: {
    zh: "打出选中的手牌。灰色的牌当前不能出，通常因为还没轮到你，或者你必须跟首引花色。",
    en: "Play the selected card. A greyed out card cannot be played right now, usually because it is not your turn or because you must follow the led suit."
  },
  cancel: {
    zh: "取消当前选牌。也可以点击周围空白或按 Esc，都不会消耗卡牌。",
    en: "Clear the selected card. Clicking empty space or pressing Esc does the same, and no card is spent."
  },
  tigress: {
    zh: "虎女(🐯)。出牌时必须选择海盗(⚔️)或逃跑(🏳️)，本墩按所选身份处理，被骷髅王(💀)吃掉的海盗模式虎女贡献 30 奖励分。",
    en: "Tigress (🐯). Declare her as a Pirate (⚔️) or an Escape (🏳️) when playing, and she behaves as that card for the trick. A pirate mode Tigress captured by the Skull King (💀) is worth thirty bonus points."
  },
  next: {
    zh: "确认已经看完本墩、本轮或终局结果。所有玩家都确认后才继续或完成对局，不会再问一次。",
    en: "Confirm that you have read the trick, round or final results. Play continues or finishes once every player confirms, without another prompt."
  },
  ghost: {
    zh: "灰胡子(👻)。双人局的幽灵第三手，自动翻暗牌顶牌且无需跟色，不叫墩也不计总分。",
    en: "Graybeard (👻), the ghost third hand in a two player game. He flips his top card automatically, never follows suit, never bids and never scores."
  },
  green: {
    zh: "绿鹦鹉 Parrot(🦜)。绿色数字花色，从 1 到 14，同色数字大者胜。14 被赢家收走时提供 10 奖励分。",
    en: "Parrot (🦜), the green numbered suit running from one to fourteen where the higher rank wins. A fourteen collected by the winner is worth ten bonus points."
  },
  yellow: {
    zh: "黄宝箱 Treasure(💰)。黄色数字花色，从 1 到 14，它是花色而不是货币。14 提供 10 奖励分。",
    en: "Treasure (💰), the yellow numbered suit running from one to fourteen. It is a suit and not a currency. A fourteen is worth ten bonus points."
  },
  purple: {
    zh: "紫地图 Map(🗺️)。紫色数字花色，从 1 到 14，同色数字大者胜。14 提供 10 奖励分。",
    en: "Map (🗺️), the purple numbered suit running from one to fourteen where the higher rank wins. A fourteen is worth ten bonus points."
  },
  black: {
    zh: "黑海盗旗 Trump(🏴‍☠️)。黑色是数字王牌花色，任意黑牌胜过普通花色，黑牌之间比较数字。14 提供 20 奖励分。",
    en: "Trump (🏴‍☠️), the black numbered suit. Any black card beats the ordinary suits and black cards compare by rank among themselves. A fourteen is worth twenty bonus points."
  },
  escape: {
    zh: "逃跑 Escape(🏳️)。可以随时打出，通常输给所有其他牌。全员都出逃跑时第一张逃跑赢墩，首引时定色权顺延。",
    en: "Escape (🏳️) can be played at any time and normally loses to everything. When every card in the trick is an escape the first one wins, and an escape in the lead passes the suit decision along."
  },
  pirate: {
    zh: "海盗 Pirate(⚔️)。胜过数字牌和美人鱼(🧜)，输给骷髅王(💀)，多张海盗时先出者胜。吃到的每张美人鱼(🧜)有 20 奖励分。",
    en: "Pirate (⚔️) beats numbered cards and the Mermaid (🧜) but loses to the Skull King (💀), and the earliest of several pirates wins. Each captured Mermaid (🧜) is worth twenty bonus points."
  },
  mermaid: {
    zh: "美人鱼 Mermaid(🧜)。胜过所有数字牌，通常输给海盗(⚔️)，但同墩出现骷髅王(💀)时一定由美人鱼获胜。吃掉骷髅王(💀)有 40 奖励分。",
    en: "Mermaid (🧜) beats every numbered card and normally loses to a Pirate (⚔️), yet she always wins a trick that contains the Skull King (💀). Capturing him is worth forty bonus points."
  },
  skull_king: {
    zh: "骷髅王 Skull King(💀)。胜过所有数字牌和海盗(⚔️)，但同墩有美人鱼(🧜)时由美人鱼获胜。吃到的每张海盗(⚔️)有 30 奖励分。",
    en: "Skull King (💀) beats every numbered card and every Pirate (⚔️), but a Mermaid (🧜) in the same trick takes it instead. Each captured Pirate (⚔️) is worth thirty bonus points."
  }
};

let skullKingHelpWidget = null;
let skullKingExplainWidget = null;
let skullKingHintWidget = null;

function initSkullKingHelpExplain() {
  if (skullKingHelpWidget || typeof window.obgCreateHelp !== "function") return;
  skullKingHelpWidget = window.obgCreateHelp(SKULL_KING_HELP_CONFIG);
  skullKingExplainWidget = window.obgCreateExplain({
    gameId: "skull_king",
    attribute: "data-sk-explain",
    explanations: SKULL_KING_EXPLAIN,
    button: document.getElementById("skullKingExplainBtn"),
    root: () => document.getElementById("skullKingPanel"),
    bypass: ["#skullKingHelpBtn", "#skullKingExplainBtn", "#skullKingHintBtn", ".obg-hint-dialog"]
  });
  document.getElementById("skullKingHelpBtn")?.addEventListener("click", () => {
    skullKingExplainWidget?.exit();
    skullKingHintWidget?.close();
    skullKingHelpWidget.open();
  });
  document.getElementById("skullKingExplainBtn")?.addEventListener("click", () => skullKingExplainWidget?.toggle());
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initSkullKingHelpExplain);
} else {
  initSkullKingHelpExplain();
}

(() => {
    "use strict";
    const byId = suffix => document.getElementById(`skullKing${suffix}`);
    const panel = byId("Panel"), header = byId("HeaderActions"), configBox = byId("ConfigBox");
    const tooltip = byId("Tooltip");
    const suits = {
        green: ["🦜", "鹦鹉", "Parrot"], yellow: ["💰", "宝箱", "Treasure"],
        purple: ["🗺️", "地图", "Map"], black: ["🏴‍☠️", "海盗旗", "Trump"],
    };
    const specials = {
        escape: ["🏳️", "逃跑", "Escape"], pirate: ["⚔️", "海盗", "Pirate"],
        mermaid: ["🧜", "美人鱼", "Mermaid"], tigress: ["🐯", "虎女", "Tigress"],
        skull_king: ["💀", "骷髅王", "Skull King"],
    };
    let view = null, selectedCard = null, selectedBid = null, pending = false;
    let pendingTimer = null, tipTimer = null, configSignature = null, renderSignature = null;
    // Help and Explain now live in the shared widgets above.
    function text(suffix, value) { byId(suffix).textContent = value; }
    function el(tag, className, value) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (value != null) node.textContent = value;
        return node;
    }
    function tip(node, key, custom) {
        node.dataset.skExplain = key; node.dataset.skTip = custom || SKULL_KING_EXPLAIN[key].zh; node.tabIndex = 0;
        return node;
    }
    function playerLabel(tag, className, pid) {
        const node = el(tag, className, name(pid));
        const index = view.players.findIndex(player => player.player_id === pid);
        const marker = el("span", `skull-king-player-marker sk-seat-${index}`, index < 0 ? "◇" : ["●", "◆", "▲", "■"][index % 4]);
        marker.setAttribute("aria-hidden", "true");
        node.prepend(marker);
        node.dataset.skTip = name(pid); node.tabIndex = 0;
        return node;
    }
    function name(pid) { return view?.ghost?.player_id === pid ? "Graybeard 👻" : view?.players.find(p => p.player_id === pid)?.name || pid || "—"; }
    function own() { return view?.players.find(p => p.player_id === view.you); }
    function escapeHint(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[character]));
    }
    function hintMarkup(language) {
        const model = window.getSkullKingHints(view, language);
        const english = language === "en";
        const notice = !socket.connected
            ? (english ? "Disconnected. Advice uses the last received state. Reconnect before acting." : "连接已断开，建议基于最后收到的状态，请重连后再行动。")
            : pending
                ? (english ? "Your action is being confirmed. Advice refreshes when the new state arrives." : "行动正在确认，收到新状态后会自动更新建议。")
                : "";
        const items = model.items.map(item =>
            '<li class="skull-king-hint-item" data-hint-type="' + escapeHint(item.action?.type || "observe") + '">'
            + '<span class="skull-king-hint-priority">' + escapeHint(item.priority) + "</span>"
            + '<div class="skull-king-hint-content"><h3>' + escapeHint(item.title) + "</h3>"
            + item.reasons.map(reason => "<p>" + escapeHint(reason) + "</p>").join("")
            + "</div></li>").join("");
        return (model.step ? '<p class="skull-king-hint-step">' + escapeHint(model.step) + "</p>" : "")
            + '<p class="skull-king-hint-summary">' + escapeHint(model.summary) + "</p>"
            + (notice ? '<p class="skull-king-hint-notice">' + escapeHint(notice) + "</p>" : "")
            + '<ol class="skull-king-hint-list">' + items + "</ol>"
            + model.notes.map(note => '<p class="skull-king-hint-note">' + escapeHint(note) + "</p>").join("");
    }
    skullKingHintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
        gameId: "skull_king",
        button: byId("HintBtn"),
        title: { zh: "💡 提示", en: "💡 Hint" },
        className: "skull-king-hint-dialog",
        onOpen: () => { skullKingExplainWidget?.exit(); skullKingHelpWidget?.close(); hideTip(); },
        render: (language) => hintMarkup(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };
    function can(kind) { return !!(!pending && socket.connected && view?.legal_actions.includes(kind)); }
    function cardInfo(card) { return card.kind === "number" ? suits[card.suit] : specials[card.kind]; }
    function cardLabel(card, mode) {
        const info = cardInfo(card);
        return `${info[0]} ${info[1]}${card.rank ? ` ${card.rank}` : ""}${mode ? ` · ${specials[mode][1]}` : ""}`;
    }
    function cardNode(card, interactive = false, mode = null) {
        const key = card.suit || card.kind, info = cardInfo(card);
        const node = el(interactive ? "button" : "div", `skull-king-card sk-${key}`);
        node.dataset.skExplain = key;
        if (interactive) {
            node.type = "button"; node.dataset.cardId = card.id;
            node.setAttribute("aria-label", cardLabel(card));
            node.setAttribute("aria-pressed", String(selectedCard === card.id));
            node.disabled = !can("play") || !view.legal_card_ids.includes(card.id);
            node.classList.toggle("is-selected", selectedCard === card.id);
            node.classList.toggle("is-illegal", view.phase === "playing" && view.current_turn === view.you && !view.legal_card_ids.includes(card.id));
            node.setAttribute("aria-description", SKULL_KING_EXPLAIN[key].zh);
        } else tip(node, key, `${cardLabel(card, mode)}：${SKULL_KING_EXPLAIN[key].zh}`);
        const top = el("span", "skull-king-card-top");
        top.append(el("strong", card.rank ? "skull-king-card-value" : "skull-king-card-role", card.rank || info[2]), el("span", "", info[0]));
        const footer = el("span", "skull-king-card-footer");
        footer.append(el("span", "skull-king-card-label", mode ? specials[mode][1] : info[1]));
        if (card.rank === 14) footer.append(el("span", "skull-king-card-bonus", "✨"));
        node.append(top, el("span", "skull-king-card-icon", info[0]), footer);
        return node;
    }
    function renderPlayers() {
        const container = byId("Players"); container.replaceChildren();
        const rows = [...view.players, ...(view.ghost ? [{...view.ghost, ghost: true}] : [])];
        text("CrewCount", `${rows.length} aboard`);
        rows.forEach(player => {
            const node = el("article", "skull-king-player");
            node.classList.toggle("is-you", player.player_id === view.you);
            node.classList.toggle("is-current", player.player_id === view.current_turn);
            node.classList.toggle("is-winner", view.winner_ids.includes(player.player_id));
            const heading = el("div", "skull-king-player-heading");
            heading.append(playerLabel("strong", "", player.player_id));
            const labels = [];
            if (player.player_id === view.you) labels.push("You");
            if (player.player_id === view.current_turn) labels.push("Playing");
            if (player.is_bot) labels.push("Bot");
            if (view.ready.includes(player.player_id)) labels.push("Ready ✓");
            if (view.winner_ids.includes(player.player_id)) labels.push("Winner");
            heading.append(el("small", "", labels.join(" · ")));
            const stats = el("div", "skull-king-player-stats");
            if (player.ghost) stats.append(tip(el("span", "", `${player.won} won`), "ghost"));
            else {
                const bid = player.bid ?? (player.bid_locked ? "🔒" : "…");
                stats.append(tip(el("span", "", `🎯 ${player.won} / ${bid}`), "target", `Won / Bid（🎯）：已赢 ${player.won} 墩，叫墩 ${bid}。`));
                stats.append(tip(el("span", "", `🏆 ${player.total_score}`), "score"));
                const bonus = view.round_summary?.players.find(p => p.player_id === player.player_id)?.bonus ?? player.bonus;
                if (bonus) stats.append(tip(el("span", "", `✨ +${bonus}`), "bonus"));
            }
            stats.append(tip(el("span", "", `🂠 ${player.hand_count}`), player.ghost ? "ghost" : "target", `Hand（🂠）：剩余 ${player.hand_count} 张暗牌。`));
            node.append(heading, stats); container.append(node);
        });
    }
    function renderTrick() {
        const container = byId("TrickCards"); container.replaceChildren();
        const order = view.trick_order.length ? view.trick_order : [...view.players.map(p => p.player_id), ...(view.ghost ? [view.ghost.player_id] : [])];
        container.style.setProperty("--sk-seats", order.length);
        container.style.setProperty("--sk-mobile-seats", Math.min(order.length, 4));
        order.forEach(pid => {
            const slot = el("div", "skull-king-trick-slot");
            slot.classList.toggle("is-winner", view.trick_result?.winner_id === pid);
            slot.classList.toggle("is-current", view.phase === "playing" && view.current_turn === pid);
            slot.classList.toggle("is-you", view.you === pid);
            const play = view.trick.find(p => p.player_id === pid);
            if (play) slot.append(cardNode(play.card, false, play.mode));
            else {
                const back = el("div", "skull-king-card sk-back");
                back.append(el("span", "skull-king-card-icon", "⚓"), el("span", "skull-king-card-label", pid === view.current_turn ? pid === view.you ? "Your turn" : "Playing…" : "Waiting"));
                slot.append(tip(back, "trick"));
            }
            const label = playerLabel("span", "skull-king-trick-name", pid);
            label.setAttribute("aria-label", `${name(pid)}${pid === view.you ? " · You" : ""}`);
            slot.append(label);
            const player = view.players.find(entry => entry.player_id === pid);
            slot.append(tip(el("span", "skull-king-trick-target", player ? `🎯 ${player.won} / ${player.bid ?? "—"}` : `👻 ${view.ghost.won} won`), player ? "target" : "ghost"));
            container.append(slot);
        });
        byId("TrickResult").classList.toggle("hidden", !view.trick_result);
        if (view.trick_result) {
            const result = view.trick_result;
            const scored = view.round_summary?.players.find(p => p.player_id === result.winner_id);
            const bonusState = scored ? (scored.exact ? "earned" : "lost") : "pending";
            const bonus = result.bonus && result.winner_id !== view.ghost?.player_id ? ` · ✨ ${result.bonus} ${bonusState}` : "";
            text("TrickResult", `${name(result.winner_id)} wins the trick${bonus}`);
            tip(byId("TrickResult"), "bonus");
        }
    }
    function renderBids() {
        const bidding = view.phase === "bidding";
        byId("BidBox").classList.toggle("hidden", !bidding);
        const container = byId("Bids"); container.replaceChildren();
        if (!bidding) return;
        const me = own();
        text("BidProgress", `${view.players.filter(p => p.bid_locked).length} / ${view.players.length} locked`);
        if (me?.bid != null) selectedBid = me.bid;
        for (let bid = 0; bid <= view.cards_dealt; bid++) {
            const button = el("button", "", bid); button.type = "button"; button.dataset.bid = bid;
            button.dataset.skExplain = "bid"; button.setAttribute("aria-label", `Bid ${bid}`);
            button.setAttribute("aria-pressed", String(selectedBid === bid)); button.disabled = !can("bid");
            container.append(button);
        }
        byId("ConfirmBid").disabled = !can("bid") || selectedBid == null;
        text("ConfirmBid", me?.bid_locked ? "Locked ✓" : "Confirm Bid");
        text("BidHint", !me ? "Waiting for the crew to bid." : me.bid_locked ? `Your bid: ${me.bid}. Waiting for the crew.` : selectedBid == null ? "Choose how many tricks you will win." : `Bid ${selectedBid} of ${view.cards_dealt} tricks · Confirm to lock.`);
    }
    function renderHand() {
        const container = byId("Hand"); container.replaceChildren();
        view.hand.forEach(card => container.append(cardNode(card, true)));
        container.parentElement.classList.toggle("is-empty", !view.hand.length);
        byId("HandBox").classList.toggle("hidden", !view.hand.length && view.phase !== "bidding");
        text("HandTitle", own() ? "Your hand" : "Spectating");
        const me = own();
        text("Target", me ? `🎯 Won ${me.won} / Bid ${me.bid ?? "—"}` : "Spectating");
        text("HandHint", !me ? "Hands stay private." : view.phase === "bidding" ? `${view.hand.length} cards · Study your hand, then bid.` :
            can("play") ? "Select a card, then confirm." : view.phase === "playing" ? `Waiting for ${name(view.current_turn)}.` : view.game_over ? "All cards played · Final standings below." : "Review the result before continuing.");
        renderSelection();
    }
    function renderSelection() {
        const card = view?.hand.find(c => c.id === selectedCard);
        byId("Selection").classList.toggle("hidden", !card);
        byId("Hand").inert = !!card;
        if (!card) return;
        text("SelectedLabel", cardLabel(card));
        const tigress = card.kind === "tigress";
        text("SelectionHint", tigress ? "CHOOSE A ROLE" : "PLAY THIS CARD?");
        positionSelection();
        byId("Play").classList.toggle("hidden", tigress);
        byId("Pirate").classList.toggle("hidden", !tigress); byId("Escape").classList.toggle("hidden", !tigress);
        ["Play", "Pirate", "Escape"].forEach(s => { byId(s).disabled = !can("play"); });
    }
    function positionSelection() {
        if (!selectedCard) return;
        const selected = byId("Hand").querySelector(`[data-card-id="${selectedCard}"]`);
        if (!selected) return;
        byId("Selection").style.top = `${selected.offsetTop}px`;
        byId("Selection").style.minHeight = `${selected.offsetHeight}px`;
    }
    function renderScores() {
        byId("RoundSummary").classList.toggle("hidden", !view.round_summary);
        const container = byId("ScoreRows"); container.replaceChildren();
        if (!view.round_summary) return;
        const final = view.game_over || view.phase === "final_review";
        text("SummaryTitle", final ? "Final standings · Full voyage" : `Round ${view.round_number} · Scores`);
        const rows = [...view.round_summary.players];
        if (final) rows.sort((first, second) => second.total_score - first.total_score);
        rows.forEach(row => {
            const node = el("div", `skull-king-score-row ${final ? "is-final" : row.exact ? "is-exact" : "is-miss"}`);
            node.classList.toggle("is-winner", final && view.winner_ids.includes(row.player_id));
            node.classList.toggle("is-you", row.player_id === view.you);
            node.append(playerLabel("strong", "", row.player_id));
            if (final) {
                const rounds = view.score_history.map(round => round.players.find(player => player.player_id === row.player_id)).filter(Boolean);
                const base = rounds.reduce((total, round) => total + round.base, 0);
                const bonus = rounds.reduce((total, round) => total + round.bonus, 0);
                node.append(el("span", "skull-king-final-total", `🏆 ${row.total_score}${view.winner_ids.includes(row.player_id) ? " · Winner" : ""}`),
                    tip(el("span", "", `Base ${base} + Bonus ${bonus} = ${row.total_score}`), "score"),
                    tip(el("span", "", `Exact bids ${rounds.filter(round => round.exact).length} / ${rounds.length}`), "target"));
                container.append(node);
                return;
            }
            node.append(
                tip(el("span", "", `🎯 ${row.won} / ${row.bid} · ${row.exact ? "Exact" : "Missed"}`), "target"),
                tip(el("span", "", `Base ${row.base} + Bonus ${row.bonus} = ${row.round_score}`), "score"),
                tip(el("span", "", `🏆 Total ${row.total_score}${row.bonus_available && !row.exact ? ` · ${row.bonus_available} bonus lost` : ""}`), "bonus"));
            container.append(node);
        });
    }
    function renderHistory() {
        const history = byId("History"), scroll = history.scrollTop;
        history.replaceChildren();
        [...view.trick_history].reverse().forEach(trick => {
            const node = el("li", "", `Trick ${trick.trick_number}: ${name(trick.winner_id)} won. `);
            node.append(el("span", "", trick.cards.map(p => `${name(p.player_id)}: ${cardLabel(p.card, p.mode)}`).join(" · ")));
            history.append(node);
        });
        if (!view.trick_history.length) history.append(el("li", "", "No completed tricks yet."));
        history.scrollTop = scroll;
        const scores = byId("ScoreHistory"), scoreScroll = scores.scrollTop; scores.replaceChildren();
        view.score_history.forEach(round => {
            const row = el("div", ""); row.append(el("strong", "", `Round ${round.round_number} · ${round.cards_dealt} cards`));
            round.players.forEach(player => {
                const entry = el("div", "skull-king-history-score");
                entry.classList.toggle("is-you", player.player_id === view.you);
                entry.append(playerLabel("strong", "", player.player_id),
                    el("span", "", `Won / Bid ${player.won} / ${player.bid} · Base ${player.base} + Bonus ${player.bonus} = ${player.round_score} → Total ${player.total_score}`));
                row.append(entry);
            });
            scores.append(row);
        });
        if (!view.score_history.length) scores.append(el("div", "", "No scored rounds yet."));
        scores.scrollTop = scoreScroll;
    }
    function render() {
        if (!view) return;
        text("Round", `Round ${view.round_number} / ${view.total_rounds}`);
        text("Trick", `Trick ${view.trick_number} / ${view.cards_dealt}`);
        text("Lead", view.led_suit ? `Lead ${suits[view.led_suit][0]} ${suits[view.led_suit][1]}` : "Lead · Open");
        byId("Table").classList.toggle("hidden", view.phase === "bidding");
        panel.dataset.skPhase = view.phase;
        text("Phase", view.phase === "bidding" ? "SECRET BIDS" : view.phase === "playing" ? "TAKE THE HELM" : view.phase === "trick_review" ? "TRICK COMPLETE" : view.phase === "round_review" ? "ROUND SCORES" : "VOYAGE COMPLETE");
        panel.classList.toggle("skull-king-your-turn", can("bid") || can("play"));
        document.body.classList.toggle("skull-king-needs-action", view.legal_actions.length > 0 && socket.connected && !pending);
        let status = own() ? own().bid_locked ? "Bid locked · Waiting for the crew" : "Study your hand · Lock in your bid" : "The crew is bidding";
        if (view.phase === "playing") status = view.current_turn === view.you ? "Your turn · Choose a card" : `${name(view.current_turn)} is playing`;
        if (view.phase === "trick_review") status = "Trick complete · Review the table";
        if (view.phase === "round_review") status = "Round complete · Scores are in";
        if (view.game_over || view.phase === "final_review") status = `Winner${view.winner_ids.length > 1 ? "s" : ""}: ${view.winner_ids.map(name).join(" · ")}`;
        if (!socket.connected) status = "Disconnected · Reconnecting…";
        text("Status", status);
        const review = ["trick_review", "round_review", "final_review", "game_over"].includes(view.phase);
        byId("Review").classList.toggle("hidden", !review);
        text("ReviewTitle", view.game_over || view.phase === "final_review" ? "Voyage complete" : view.phase === "trick_review" ? "Trick complete" : "Round complete");
        text("Ready", view.game_over ? "Final scores are below." : `${view.ready.length} / ${view.players.length} ready`);
        byId("Next").classList.toggle("hidden", view.game_over);
        text("Next", view.ready.includes(view.you) ? "Ready ✓" : view.phase === "final_review" ? "Confirm Results" : view.phase === "trick_review" ? "Next Trick" : "Next Round");
        byId("Next").disabled = !can(view.phase === "final_review" ? "confirm_results" : view.phase === "trick_review" ? "next_trick" : "next_round");
        renderPlayers(); renderTrick(); renderBids(); renderHand(); renderScores(); renderHistory();
        skullKingHintWidget.refresh();
    }
    function dispatch(kind, fields = {}) {
        if (!can(kind)) return;
        pending = true; clearTimeout(pendingTimer);
        const context = Object.fromEntries(["game_token", "round_number", "trick_number"].map(key => [key, view[key]]));
        pendingTimer = setTimeout(() => { pending = false; render(); }, 3000);
        render(); sendAction({type: kind, ...context, ...fields});
    }
    function deselect() {
        const previousCard = selectedCard;
        const restoreFocus = byId("Selection").contains(document.activeElement);
        selectedCard = null;
        panel.querySelectorAll("[data-card-id]").forEach(node => { node.classList.remove("is-selected"); node.setAttribute("aria-pressed", "false"); });
        renderSelection();
        if (restoreFocus) panel.querySelector(`[data-card-id="${previousCard}"]`)?.focus({preventScroll: true});
    }
    byId("Bids").addEventListener("click", event => {
        const button = event.target.closest("[data-bid]");
        if (!button || !can("bid")) return;
        selectedBid = Number(button.dataset.bid); renderBids();
    });
    byId("ConfirmBid").addEventListener("click", () => { if (selectedBid != null) dispatch("bid", {bid: selectedBid}); });
    byId("Hand").addEventListener("click", event => {
        const button = event.target.closest("[data-card-id]");
        if (!button || !can("play") || !view.legal_card_ids.includes(button.dataset.cardId)) return;
        selectedCard = selectedCard === button.dataset.cardId ? null : button.dataset.cardId;
        renderHand();
        if (selectedCard) byId(view.hand.find(card => card.id === selectedCard).kind === "tigress" ? "Pirate" : "Play").focus({preventScroll: true});
    });
    function play(mode) { if (selectedCard) dispatch("play", {card_id: selectedCard, ...(mode ? {mode} : {})}); }
    byId("Play").addEventListener("click", () => play());
    byId("Pirate").addEventListener("click", () => play("pirate"));
    byId("Escape").addEventListener("click", () => play("escape"));
    byId("Cancel").addEventListener("click", deselect);
    byId("Next").addEventListener("click", () => dispatch(view?.phase === "final_review" ? "confirm_results" : view?.phase === "trick_review" ? "next_trick" : "next_round"));
    byId("HintBtn").addEventListener("click", () => skullKingHintWidget.open());

    function hideTip() { clearTimeout(tipTimer); tooltip.classList.add("hidden"); }
    function showTip(target, autoHide = false) {
        if (!target) return;
        clearTimeout(tipTimer); tooltip.textContent = target.dataset.skTip; tooltip.classList.remove("hidden");
        const rect = target.getBoundingClientRect(), box = tooltip.getBoundingClientRect();
        tooltip.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - box.width - 12))}px`;
        tooltip.style.top = `${rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7)}px`;
        if (autoHide) tipTimer = setTimeout(hideTip, 3000);
    }
    document.addEventListener("keydown", event => {
        if (panel.classList.contains("hidden") || event.key !== "Escape" || skullKingHintWidget.isOpen()) return;
        hideTip(); deselect();
    }, true);
    document.addEventListener("click", event => {
        if (!panel.classList.contains("hidden") && !event.target.closest("button, input, select, dialog, summary, a")) deselect();
    });
    panel.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-sk-tip]")); });
    panel.addEventListener("pointerout", event => { if (event.pointerType === "mouse") hideTip(); });
    panel.addEventListener("focusin", event => showTip(event.target.closest("[data-sk-tip]")));
    panel.addEventListener("focusout", hideTip);
    panel.addEventListener("click", event => {
        if (event.target.closest("button, input, select, summary")) { hideTip(); return; }
        const target = event.target.closest("[data-sk-tip]");
        if (target) showTip(target, true); else hideTip();
    });
    document.addEventListener("scroll", hideTip, true); window.addEventListener("resize", () => { hideTip(); positionSelection(); }); window.addEventListener("blur", hideTip);

    function clearState() {
        skullKingHintWidget.close();
        view = null; selectedCard = null; selectedBid = null; pending = false; renderSignature = null;
        byId("Hand").inert = false;
        byId("Hand").parentElement.classList.remove("is-empty");
        byId("Table").classList.remove("hidden");
        byId("HandBox").classList.remove("hidden");
        delete panel.dataset.skPhase;
        panel.classList.remove("skull-king-your-turn");
        document.body.classList.remove("skull-king-needs-action");
        clearTimeout(pendingTimer); hideTip();
        ["Hand", "Players", "TrickCards", "Bids", "ScoreRows", "History", "ScoreHistory"].forEach(s => byId(s).replaceChildren());
        ["BidBox", "Review", "RoundSummary", "TrickResult", "Selection"].forEach(s => byId(s).classList.add("hidden"));
        ["ConfirmBid", "Next", "Play", "Pirate", "Escape"].forEach(s => { byId(s).disabled = true; });
        text("Phase", "ALL ABOARD"); text("CrewCount", "");
        text("Status", "Waiting to start"); text("Round", "Round —"); text("Trick", "Trick —");
        text("Lead", "Lead —"); text("Target", "🎯 —"); text("HandHint", "Your cards will appear here.");
    }
    function syncConfig(state) {
        const visible = state?.game_type === "skull_king" && state.status === "lobby";
        configBox.classList.toggle("hidden", !visible); configBox.setAttribute("aria-hidden", String(!visible));
        if (state?.game_type !== "skull_king") return;
        const signature = JSON.stringify([state.room_id, state.game_config]);
        if (signature !== configSignature) { byId("Schedule").value = state.game_config?.schedule || "standard"; configSignature = signature; }
        if (visible && view) clearState();
    }
    window.getSkullKingConfig = () => view && currentRoomState?.status !== "lobby" ? {...view.config} : {schedule: byId("Schedule").value};
    window.renderSkullKingGameState = data => {
        if (data?.view?.game_id !== "skull_king" || currentGameType !== "skull_king") return;
        if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
        const incoming = data.view;
        const signature = JSON.stringify([data.room_id, incoming.game_token, incoming.revision, incoming.you]);
        if (signature === renderSignature) return;
        if (!view || view.game_token !== incoming.game_token || view.round_number !== incoming.round_number) selectedBid = null;
        if (!view || view.game_token !== incoming.game_token || view.trick_number !== incoming.trick_number || view.round_number !== incoming.round_number || !incoming.legal_card_ids.includes(selectedCard)) selectedCard = null;
        pending = false; clearTimeout(pendingTimer); hideTip(); renderSignature = signature; view = incoming; render();
    };
    window.clearSkullKingState = clearState;
    window.showSkullKingHeaderActions = visible => {
        header.style.display = visible ? "flex" : "none";
        if (!visible) { clearState(); configBox.classList.add("hidden"); configBox.setAttribute("aria-hidden", "true"); }
        else if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
    };
    function sync() {
        socket.on("room:state", syncConfig);
        socket.on("system:error", () => { pending = false; clearTimeout(pendingTimer); render(); });
        socket.on("disconnect", () => { pending = false; clearTimeout(pendingTimer); hideTip(); render(); });
        socket.on("connect", render);
        if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
        if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "skull_king") window.renderSkullKingGameState(lastGameStatePayload);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, {once: true});
    else sync();
})();
