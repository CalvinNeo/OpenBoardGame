// Mythical Dice: Help, Explain, Hint and the dice table.
const MYTHICAL_DICE_HELP_CONFIG = {
  gameId: "mythical_dice",
  title: {zh: "神骰鬼脸 · Mythical Dice", en: "Mythical Dice"},
  basic: {
    win: {
      zh: "全部轮次结束后，累计总分最高的玩家获胜，平分则共享胜利。",
      en: "After the last round the player with the highest total wins, and tied players share the victory."
    },
    turn: {
      zh: "每轮先按轮次数抽骰子并秘密叫墩(🎯)，然后每墩每人掷一颗骰子，最高的人赢下这一墩。",
      en: "Each round you draw dice, secretly bid (🎯) your tricks, then everyone rolls one die per trick and the highest die takes it."
    },
    key: {
      zh: "只有赢墩数正好等于叫墩数才得分，赢多或赢少都会扣分。",
      en: "You score only when your tricks match your bid exactly, because too many or too few both cost points."
    }
  },
  sections: [
    {
      id: "quickstart",
      label: {zh: "上手流程", en: "Quick start"},
      html: {
        zh: `<h3>一轮只有四步</h3>
<ol>
<li>看骰子。第几轮就抽几颗，别人看不到你的骰子。</li>
<li>叫墩(🎯)。点一个数字，再点 Confirm Bid，所有人锁定后同时公开。</li>
<li>掷骰。轮到你时点一颗手里的骰子，再点 Roll。</li>
<li>确认。每墩结束点 Next Trick，每轮结束点 Next Round，最后点 Confirm Results。</li>
</ol>
<h3>第 1、2 步：看骰子和叫墩</h3>
<figure class="md-help-figure"><img src="/static/assets/mythical_dice/help-bidding.png?v=1" width="394" height="325" alt="手机版叫墩界面，标出了骰子、叫墩数字、Confirm Bid 和锁定进度"></figure>
<ol class="md-help-legend">
<li><b>Your dice</b>。每颗骰子都写着六个面，先看清强弱再叫墩。</li>
<li><b>叫墩数字</b>。点一下选中，确认前可以改。</li>
<li><b>Confirm Bid</b>。点了才算锁定。</li>
<li><b>锁定进度</b>。几个人已经交了自己的叫墩。</li>
</ol>
<h3>第 3 步：掷骰</h3>
<figure class="md-help-figure"><img src="/static/assets/mythical_dice/help-roll.png?v=1" width="394" height="666" alt="手机版掷骰界面，标出了本墩骰面、首色、目标、确认层和 Roll"></figure>
<ol class="md-help-legend">
<li><b>This trick</b>。这一墩大家掷出的骰面，赢家会镶金边。</li>
<li><b>Lead</b>。本墩首色，有这一色就必须先跟这一色。</li>
<li><b>Target</b>。你的目标(🎯)，已赢墩数和叫墩数。</li>
<li><b>确认层</b>。点一颗骰子后出现，蒙版上有 Roll 和 Cancel。</li>
<li><b>Roll</b>。确认掷出。按 Esc 或点空白处取消。</li>
</ol>
<h3>第 4 步：确认</h3>
<figure class="md-help-figure"><img src="/static/assets/mythical_dice/help-review.png?v=1" width="394" height="590" alt="手机版墩末界面，标出了本墩结果、Next Trick 和确认进度"></figure>
<ol class="md-help-legend">
<li><b>本墩结果</b>。谁赢了，有没有奖励(✨)。</li>
<li><b>Next Trick</b>。看完点它。</li>
<li><b>确认进度</b>。全桌都点了才发下一墩。</li>
</ol>
<h3>新手最容易错的三件事</h3>
<ul>
<li>赢多了也扣分。叫 2 墩赢 3 墩同样算没叫准，赢够之后要学会躲墩。</li>
<li>骰子变灰不是坏了，多半是你必须先跟本墩首色。</li>
<li>白旗(🏳️)算 0。只有整墩全是白旗(🏳️)时，先掷的人赢。</li>
</ul>`,
        en: `<h3>A round has four steps</h3>
<ol>
<li>Read your dice. Round N deals N dice to each player and nobody else sees them.</li>
<li>Bid (🎯). Tap a number, then Confirm Bid. Every bid is revealed once all players lock in.</li>
<li>Roll. On your turn tap one of your dice, then press Roll.</li>
<li>Confirm. Press Next Trick after each trick, Next Round after each round and Confirm Results at the end.</li>
</ol>
<h3>Steps 1 and 2: read your dice and bid</h3>
<figure class="md-help-figure"><img src="/static/assets/mythical_dice/help-bidding.png?v=1" width="394" height="325" alt="The phone layout while bidding, with the dice, bid numbers, Confirm Bid and the lock counter marked"></figure>
<ol class="md-help-legend">
<li><b>Your dice</b>. Every die shows its six faces, so read it before you bid.</li>
<li><b>Bid numbers</b>. Tap one to select it. You can change it until you confirm.</li>
<li><b>Confirm Bid</b>. The bid is locked only after you press this.</li>
<li><b>Lock counter</b>. How many players have submitted a bid.</li>
</ol>
<h3>Step 3: roll a die</h3>
<figure class="md-help-figure"><img src="/static/assets/mythical_dice/help-roll.png?v=1" width="394" height="666" alt="The phone layout while rolling, with the trick faces, lead colour, target, confirmation layer and Roll marked"></figure>
<ol class="md-help-legend">
<li><b>This trick</b>. The dice rolled in this trick. The winner gets a gold frame.</li>
<li><b>Lead</b>. The led colour. If you hold it, you must follow it.</li>
<li><b>Target</b>. Your target (🎯): tricks won and tricks bid.</li>
<li><b>Confirmation layer</b>. It appears after you tap a die and offers Roll and Cancel.</li>
<li><b>Roll</b>. Confirms the roll. Esc or a tap on empty space backs out.</li>
</ol>
<h3>Step 4: confirm</h3>
<figure class="md-help-figure"><img src="/static/assets/mythical_dice/help-review.png?v=1" width="394" height="590" alt="The phone layout after a trick, with the trick result, Next Trick and ready counter marked"></figure>
<ol class="md-help-legend">
<li><b>Trick result</b>. Who won and whether it carried a Bonus (✨).</li>
<li><b>Next Trick</b>. Press it once you have read the result.</li>
<li><b>Ready counter</b>. The next trick starts after everyone presses it.</li>
</ol>
<h3>Three common beginner mistakes</h3>
<ul>
<li>Winning too many tricks costs points too. Bid two, win three, and you still missed, so learn to duck once you have your bid.</li>
<li>A greyed die is not broken. Usually you must follow the led colour in this trick.</li>
<li>A White Flag (🏳️) counts as zero. Only when the whole trick shows flags does the first roller win.</li>
</ul>`
      }
    },
    {
      id: "dice",
      label: {zh: "骰子", en: "Dice"},
      html: {
        zh: `<h3>袋子里有 36 颗骰子</h3>
<table class="md-help-table">
<thead><tr><th>骰子</th><th>颗数</th><th>六个面</th></tr></thead>
<tbody>
<tr><td>牛头怪(🐂)</td><td>1</td><td>🐂 🐂 🐂 🐂 🏳️ 🏳️</td></tr>
<tr><td>狮鹫(🦅)</td><td>3</td><td>🦅 🦅 🦅 🦅 🏳️ 🏳️</td></tr>
<tr><td>美人鱼(🧜)</td><td>2</td><td>🧜 🧜 🧜 🧜 🏳️ 🏳️</td></tr>
<tr><td>红骰</td><td>7</td><td>7 7 6 6 5 5</td></tr>
<tr><td>黄骰</td><td>7</td><td>5 5 4 4 3 3</td></tr>
<tr><td>紫骰</td><td>8</td><td>3 3 2 2 1 1</td></tr>
<tr><td>灰骰</td><td>8</td><td>7 1 1 🏳️ 🏳️ 🏳️</td></tr>
</tbody>
</table>
<p>前三种是特殊骰。掷出符号面时比任何数字都大，掷出白旗(🏳️)则算 0。</p>
<p>颜色只说明骰子有哪些面。比数字时不看颜色，谁的数字大谁赢。</p>`,
        en: `<h3>The bag holds 36 dice</h3>
<table class="md-help-table">
<thead><tr><th>Die</th><th>Copies</th><th>Six faces</th></tr></thead>
<tbody>
<tr><td>Minotaur (🐂)</td><td>1</td><td>🐂 🐂 🐂 🐂 🏳️ 🏳️</td></tr>
<tr><td>Griffin (🦅)</td><td>3</td><td>🦅 🦅 🦅 🦅 🏳️ 🏳️</td></tr>
<tr><td>Mermaid (🧜)</td><td>2</td><td>🧜 🧜 🧜 🧜 🏳️ 🏳️</td></tr>
<tr><td>Red die</td><td>7</td><td>7 7 6 6 5 5</td></tr>
<tr><td>Yellow die</td><td>7</td><td>5 5 4 4 3 3</td></tr>
<tr><td>Purple die</td><td>8</td><td>3 3 2 2 1 1</td></tr>
<tr><td>Grey die</td><td>8</td><td>7 1 1 🏳️ 🏳️ 🏳️</td></tr>
</tbody>
</table>
<p>The first three are special dice. A symbol face beats every number, while a White Flag (🏳️) counts as zero.</p>
<p>Colour only tells you which faces a die carries. When numbers are compared the colour does not matter, and the highest number wins.</p>`
      }
    },
    {
      id: "tricks",
      label: {zh: "跟色和比大小", en: "Following and winning"},
      html: {
        zh: `<h3>怎么掷</h3>
<ul>
<li>领出的人可以掷任意一颗骰子。</li>
<li>本墩第一颗如果是数字骰，后面的人手里有这一色就必须跟这一色。</li>
<li>特殊骰永远可以掷，哪怕你有首色。</li>
<li>手里没有首色时，可以掷任何一颗。</li>
<li>先掷的是特殊骰时，本墩首色由之后第一颗数字骰决定。</li>
</ul>
<h3>谁赢这一墩</h3>
<table class="md-help-table">
<thead><tr><th>情况</th><th>赢家</th></tr></thead>
<tbody>
<tr><td>没有符号面</td><td>数字最大的人，不看颜色。数字相同时后掷的人赢。</td></tr>
<tr><td>整墩都是白旗(🏳️)</td><td>这一墩第一个掷骰的人。</td></tr>
<tr><td>牛头怪(🐂)对狮鹫(🦅)</td><td>牛头怪(🐂)。</td></tr>
<tr><td>狮鹫(🦅)对美人鱼(🧜)</td><td>狮鹫(🦅)。</td></tr>
<tr><td>美人鱼(🧜)对牛头怪(🐂)</td><td>美人鱼(🧜)。</td></tr>
<tr><td>三种符号同时出现</td><td>美人鱼(🧜)。</td></tr>
<tr><td>同一符号出现多次</td><td>最后掷出的人。</td></tr>
</tbody>
</table>
<p>赢墩的人收走本墩所有骰子，并领出下一墩。最后一墩的赢家领出下一轮。</p>`,
        en: `<h3>How a trick is rolled</h3>
<ul>
<li>The leader may roll any die.</li>
<li>When the first die of a trick is a number die, later players who hold that colour must follow it.</li>
<li>A special die can always be rolled, even when you hold the led colour.</li>
<li>If you do not hold the led colour you may roll anything.</li>
<li>When a special die is led, the first number die rolled afterwards sets the colour.</li>
</ul>
<h3>Who wins the trick</h3>
<table class="md-help-table">
<thead><tr><th>Situation</th><th>Winner</th></tr></thead>
<tbody>
<tr><td>No symbol faces</td><td>The highest number, whatever its colour. Ties go to the later roller.</td></tr>
<tr><td>Every die shows a White Flag (🏳️)</td><td>The player who started the trick.</td></tr>
<tr><td>Minotaur (🐂) against Griffin (🦅)</td><td>Minotaur (🐂).</td></tr>
<tr><td>Griffin (🦅) against Mermaid (🧜)</td><td>Griffin (🦅).</td></tr>
<tr><td>Mermaid (🧜) against Minotaur (🐂)</td><td>Mermaid (🧜).</td></tr>
<tr><td>All three symbols in one trick</td><td>Mermaid (🧜).</td></tr>
<tr><td>The same symbol several times</td><td>The last one rolled.</td></tr>
</tbody>
</table>
<p>The winner takes every die of the trick and leads the next one. The winner of the last trick leads the next round.</p>`
      }
    },
    {
      id: "scoring",
      label: {zh: "计分", en: "Scoring"},
      html: {
        zh: `<h3>每轮怎么算分</h3>
<table class="md-help-table">
<thead><tr><th>叫墩</th><th>叫准</th><th>没叫准</th></tr></thead>
<tbody>
<tr><td>1 墩或更多</td><td>每赢一墩 +20</td><td>每差一墩 -10</td></tr>
<tr><td>0 墩</td><td>+10 × 当前轮数</td><td>-10 × 当前轮数</td></tr>
</tbody>
</table>
<h3>奖励(✨)</h3>
<ul>
<li>牛头怪(🐂)赢下一墩，墩里每有一个狮鹫(🦅)符号面就 +30。</li>
<li>美人鱼(🧜)赢下一墩并压过牛头怪(🐂)，+50。</li>
<li>只有本轮叫墩准确才发奖励(✨)，而且被打败的那颗骰子不能是白旗(🏳️)。</li>
</ul>
<h3>轮数</h3>
<p>3 到 4 人玩 8 轮，5 人玩 7 轮，6 人玩 6 轮。第几轮就抽几颗骰子。</p>`,
        en: `<h3>Round scoring</h3>
<table class="md-help-table">
<thead><tr><th>Your bid</th><th>Exact</th><th>Missed</th></tr></thead>
<tbody>
<tr><td>One trick or more</td><td>+20 per trick won</td><td>-10 per trick of difference</td></tr>
<tr><td>Zero tricks</td><td>+10 × the current round number</td><td>-10 × the current round number</td></tr>
</tbody>
</table>
<h3>Bonus (✨)</h3>
<ul>
<li>When the Minotaur (🐂) wins a trick, it earns +30 for each Griffin (🦅) symbol in that trick.</li>
<li>When the Mermaid (🧜) wins a trick and defeats the Minotaur (🐂), it earns +50.</li>
<li>Bonus (✨) is paid only when your bid was exact, and the defeated die must not show a White Flag (🏳️).</li>
</ul>
<h3>Number of rounds</h3>
<p>Three or four players play eight rounds, five players play seven and six players play six. Round N deals N dice to everyone.</p>`
      }
    },
    {
      id: "variant",
      label: {zh: "简化变体", en: "Simplified variant"},
      html: {
        zh: `<h3>简化变体</h3>
<p>在 Room Control 的 Rules 里选 Simplified，会改两条规则。</p>
<ul>
<li>叫墩没叫准不再扣分，只是不加分。</li>
<li>不再发放奖励(✨)。</li>
</ul>
<p>其他规则不变，适合第一次玩。</p>`,
        en: `<h3>Simplified variant</h3>
<p>Choose Simplified under Rules in Room Control to change two things.</p>
<ul>
<li>A missed bid no longer loses points, it simply scores nothing.</li>
<li>No Bonus (✨) is paid.</li>
</ul>
<p>Everything else stays the same, which makes it a gentle first game.</p>`
      }
    }
  ]
};

const MYTHICAL_DICE_EXPLAIN = {
  round: {
    zh: "当前是第几轮，以及总共几轮。第几轮每人就抽几颗骰子。3 到 4 人共 8 轮，5 人 7 轮，6 人 6 轮。",
    en: "Which round is being played and how many there are. Round N deals N dice to each player. Three or four players play eight rounds, five play seven and six play six."
  },
  trick: {
    zh: "本轮的第几墩。每墩每人掷一颗骰子，赢家收走这一墩并领出下一墩。",
    en: "Which trick of the round is being played. Everyone rolls one die, and the winner takes the trick and leads the next one."
  },
  lead: {
    zh: "本墩首色。数字骰必须跟这一色，手里没有才能掷别的数字骰。特殊骰随时可以改掷，特殊骰领出时首色由第一颗数字骰决定。",
    en: "The led colour of this trick. Number dice must follow it unless you hold none, while a special die can always be rolled. A special die in the lead leaves the colour to the first number die."
  },
  bid: {
    zh: "叫墩(🎯)。选你预计本轮能赢的墩数，再按 Confirm Bid 锁定。所有人锁定后同时公开，锁定后不能改。",
    en: "Your bid (🎯). Choose how many tricks you expect to win and press Confirm Bid to lock it. Every bid is revealed together once all are locked and cannot be changed."
  },
  target: {
    zh: "Won / Bid 是已赢墩数和叫墩数，必须刚好相等。骰子(🎲)是手里还剩几颗。",
    en: "Won / Bid shows tricks taken against the bid target, which must match exactly. The die icon (🎲) counts the dice left in hand."
  },
  hand: {
    zh: "手里还没掷的骰子(🎲)。每颗都显示六个面，掷出哪一面由服务器随机决定。",
    en: "The dice (🎲) you have not rolled yet. Each shows its six faces, and the server picks the face at random when you roll."
  },
  score: {
    zh: "总分(🏆)，只包含已经结算的轮次。叫墩准确才有奖励(✨)。",
    en: "Total score (🏆), counting only finished rounds. Bonus (✨) is paid only on an exact bid."
  },
  bonus: {
    zh: "奖励(✨)。牛头怪(🐂)赢墩时每压过一个狮鹫(🦅)符号面 +30，美人鱼(🧜)压过牛头怪(🐂) +50。只有本轮叫墩准确才兑现。",
    en: "Bonus (✨). A Minotaur (🐂) that wins earns +30 per Griffin (🦅) symbol in the trick, and a Mermaid (🧜) that defeats the Minotaur (🐂) earns +50. It is paid only when the bid was exact."
  },
  roll: {
    zh: "掷出选中的骰子。灰色的骰子这一墩不能掷，通常因为还没轮到你，或你必须先跟首色。",
    en: "Roll the selected die. A greyed out die cannot be rolled in this trick, usually because it is not your turn or because you must follow the led colour."
  },
  cancel: {
    zh: "取消选中的骰子。点空白处或按 Esc 也可以，都不会消耗骰子。",
    en: "Clear the selected die. Clicking empty space or pressing Esc does the same, and no die is spent."
  },
  next: {
    zh: "确认已经看完本墩、本轮或终局结果。全桌都确认后才继续，不会再问一次。",
    en: "Confirm that you have read the trick, round or final results. Play continues or finishes once everyone confirms, without another prompt."
  },
  result: {
    zh: "本墩结果。谁赢下这一墩，以及这一墩带了多少奖励(✨)。",
    en: "The result of this trick. Who won it and how much Bonus (✨) it carries."
  },
  players: {
    zh: "所有玩家。每人一行，显示叫墩、已赢墩数、总分、待发奖励和已经收走的骰子。",
    en: "Every player, with their bid, tricks won, total score, pending bonus and the dice they have taken."
  },
  bag: {
    zh: "袋子里每种骰子还剩几颗。每轮开始时全部 36 颗骰子回到袋中重新抽取。",
    en: "How many dice of each kind are left in the bag. All 36 dice return to the bag at the start of every round."
  },
  flag: {
    zh: "白旗(🏳️)。算作 0，是最弱的面，出现在特殊骰和灰骰上。整墩都是白旗(🏳️)时，先掷的人赢。",
    en: "White Flag (🏳️). It counts as zero, the weakest face, and appears on the special dice and the grey dice. When the whole trick shows flags the first roller wins."
  },
  minotaur: {
    zh: "牛头怪(🐂)。棕色特殊骰，全场只有 1 颗，四个牛头怪(🐂)面加两个白旗(🏳️)。符号面大过所有数字和大过狮鹫(🦅)，但输给美人鱼(🧜)。用它赢墩时，墩里每个狮鹫(🦅)符号面 +30 奖励(✨)。",
    en: "Minotaur (🐂). A brown special die, the only one in the bag, with four Minotaur (🐂) faces and two White Flag (🏳️) faces. Its symbol beats every number and the Griffin (🦅), but loses to the Mermaid (🧜). Each Griffin (🦅) symbol in a trick it wins is worth +30 Bonus (✨)."
  },
  griffin: {
    zh: "狮鹫(🦅)。绿色特殊骰，共 3 颗，四个狮鹫(🦅)面加两个白旗(🏳️)。符号面大过所有数字和大过美人鱼(🧜)，但输给牛头怪(🐂)。多颗同时出现时后掷的赢。",
    en: "Griffin (🦅). A green special die, three in the bag, with four Griffin (🦅) faces and two White Flag (🏳️) faces. Its symbol beats every number and the Mermaid (🧜), but loses to the Minotaur (🐂). When several appear the last one rolled wins."
  },
  mermaid: {
    zh: "美人鱼(🧜)。蓝色特殊骰，共 2 颗，四个美人鱼(🧜)面加两个白旗(🏳️)。符号面大过所有数字和大过牛头怪(🐂)，但输给狮鹫(🦅)。三种符号同时出现时由美人鱼(🧜)赢，压过牛头怪(🐂)有 +50 奖励(✨)。",
    en: "Mermaid (🧜). A blue special die, two in the bag, with four Mermaid (🧜) faces and two White Flag (🏳️) faces. Its symbol beats every number and the Minotaur (🐂), but loses to the Griffin (🦅). When all three symbols appear the Mermaid (🧜) wins, and defeating the Minotaur (🐂) is worth +50 Bonus (✨)."
  },
  red: {
    zh: "红骰。数字骰，共 7 颗，六个面是 7 7 6 6 5 5，是数字骰里最强的。",
    en: "Red die. A number die, seven in the bag, with faces 7 7 6 6 5 5. It is the strongest number die."
  },
  yellow: {
    zh: "黄骰。数字骰，共 7 颗，六个面是 5 5 4 4 3 3，强度居中。",
    en: "Yellow die. A number die, seven in the bag, with faces 5 5 4 4 3 3. It sits in the middle."
  },
  purple: {
    zh: "紫骰。数字骰，共 8 颗，六个面是 3 3 2 2 1 1，很难受让墩，适合叫 0 时用。",
    en: "Purple die. A number die, eight in the bag, with faces 3 3 2 2 1 1. It rarely wins and is handy when you want to lose a trick."
  },
  grey: {
    zh: "灰骰。数字骰，共 8 颗，六个面是 7 1 1 和三个白旗(🏳️)。它要么掷出最大的 7，要么几乎没用。",
    en: "Grey die. A number die, eight in the bag, with faces 7, 1, 1 and three White Flag (🏳️) faces. It either rolls the highest number or is nearly useless."
  }
};

let mythicalDiceHelpWidget = null;
let mythicalDiceExplainWidget = null;
let mythicalDiceHintWidget = null;

function initMythicalDiceHelpExplain() {
  if (mythicalDiceHelpWidget || typeof window.obgCreateHelp !== "function") return;
  mythicalDiceHelpWidget = window.obgCreateHelp(MYTHICAL_DICE_HELP_CONFIG);
  mythicalDiceExplainWidget = window.obgCreateExplain({
    gameId: "mythical_dice",
    attribute: "data-md-explain",
    explanations: MYTHICAL_DICE_EXPLAIN,
    button: document.getElementById("mythicalDiceExplainBtn"),
    root: () => document.getElementById("mythicalDicePanel"),
    bypass: ["#mythicalDiceHelpBtn", "#mythicalDiceExplainBtn", "#mythicalDiceHintBtn", ".obg-hint-dialog"]
  });
  document.getElementById("mythicalDiceHelpBtn")?.addEventListener("click", () => {
    mythicalDiceExplainWidget?.exit();
    mythicalDiceHintWidget?.close();
    mythicalDiceHelpWidget.open();
  });
  document.getElementById("mythicalDiceExplainBtn")?.addEventListener("click", () => mythicalDiceExplainWidget?.toggle());
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initMythicalDiceHelpExplain);
} else {
  initMythicalDiceHelpExplain();
}

(() => {
  "use strict";
  const byId = suffix => document.getElementById(`mythicalDice${suffix}`);
  const panel = byId("Panel"), header = byId("HeaderActions"), configBox = byId("ConfigBox");
  const tooltip = byId("Tooltip");
  const KINDS = {
    minotaur: {emoji: "🐂", zh: "牛头怪", en: "Minotaur", special: true},
    griffin: {emoji: "🦅", zh: "狮鹫", en: "Griffin", special: true},
    mermaid: {emoji: "🧜", zh: "美人鱼", en: "Mermaid", special: true},
    red: {zh: "红骰", en: "Red die", special: false},
    yellow: {zh: "黄骰", en: "Yellow die", special: false},
    purple: {zh: "紫骰", en: "Purple die", special: false},
    grey: {zh: "灰骰", en: "Grey die", special: false},
  };
  const SEAT_SHAPES = ["●", "◆", "▲", "■", "◉", "▼"];
  let view = null, selectedDie = null, selectedBid = null, pending = false;
  let pendingTimer = null, tipTimer = null, configSignature = null, renderSignature = null;

  function lang() { return window.obgHelpLang && window.obgHelpLang() === "en" ? "en" : "zh"; }
  function text(suffix, value) { byId(suffix).textContent = value; }
  function el(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value != null) node.textContent = value;
    return node;
  }
  function explainText(key) { return MYTHICAL_DICE_EXPLAIN[key] ? MYTHICAL_DICE_EXPLAIN[key][lang()] : ""; }
  function tip(node, key, custom) {
    node.dataset.mdExplain = key;
    node.dataset.mdTip = custom || explainText(key);
    node.tabIndex = 0;
    return node;
  }
  function kindName(kind) { const info = KINDS[kind]; return info ? info[lang()] : kind; }
  function faceText(face) {
    if (typeof face === "number") return String(face);
    if (face === "flag") return "🏳️";
    return KINDS[face] ? KINDS[face].emoji : String(face);
  }
  function faceName(face) {
    if (typeof face === "number") return String(face);
    if (face === "flag") return lang() === "en" ? "White flag" : "白旗";
    return kindName(face);
  }
  function facesText(die) { return die.faces.map(faceText).join(" "); }
  function name(pid) { return view?.players.find(player => player.player_id === pid)?.name || pid || "—"; }
  function own() { return view?.players.find(player => player.player_id === view.you); }
  function can(kind) { return !!(!pending && socket.connected && view?.legal_actions.includes(kind)); }
  function isMyTurn() { return view?.phase === "playing" && view.current_turn === view.you; }

  function marker(index) {
    const node = el("span", `mythical-dice-player-marker md-seat-${Math.max(0, index)}`, SEAT_SHAPES[Math.max(0, index) % SEAT_SHAPES.length]);
    node.setAttribute("aria-hidden", "true");
    return node;
  }
  function playerLabel(tag, className, pid) {
    const node = el(tag, className);
    node.append(marker(view.players.findIndex(player => player.player_id === pid)), document.createTextNode(name(pid)));
    node.dataset.mdTip = name(pid);
    node.tabIndex = 0;
    return node;
  }
  function faceChip(face, kind) {
    const chip = el("span", `mythical-dice-face${kind ? " k-" + kind : ""}`, faceText(face));
    if (face === "flag") chip.classList.add("is-flag");
    else if (typeof face !== "number") chip.classList.add("is-symbol");
    return chip;
  }
  function handDieNode(die) {
    const info = KINDS[die.kind];
    const node = el("button", `mythical-dice-die k-${die.kind}`);
    node.type = "button";
    node.dataset.dieId = die.id;
    node.dataset.mdExplain = die.kind;
    node.setAttribute("aria-label", `${kindName(die.kind)}: ${facesText(die)}`);
    node.setAttribute("aria-pressed", String(selectedDie === die.id));
    node.disabled = !can("roll") || !view.legal_die_ids.includes(die.id);
    node.classList.toggle("is-selected", selectedDie === die.id);
    node.classList.toggle("is-illegal", isMyTurn() && !view.legal_die_ids.includes(die.id));
    const top = el("span", "mythical-dice-die-top");
    top.append(el("strong", "mythical-dice-die-name", kindName(die.kind)),
      el("span", "mythical-dice-die-tag", info.special ? (lang() === "en" ? "special" : "特殊") : (lang() === "en" ? "number" : "数字")));
    const faces = el("span", "mythical-dice-die-faces");
    die.faces.forEach(face => faces.append(faceChip(face)));
    node.append(top, faces);
    return node;
  }
  function rolledNode(play) {
    const node = el("div", `mythical-dice-die is-rolled k-${play.die.kind}`);
    node.dataset.mdExplain = play.face === "flag" ? "flag" : play.die.kind;
    node.dataset.mdTip = `${kindName(play.die.kind)} → ${faceName(play.face)}。${explainText(play.face === "flag" ? "flag" : play.die.kind)}`;
    node.tabIndex = 0;
    const top = el("span", "mythical-dice-die-top", kindName(play.die.kind));
    node.append(top, el("span", "mythical-dice-face-big", faceText(play.face)),
      el("span", "mythical-dice-die-name", faceName(play.face)));
    return node;
  }

  function escapeHint(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[character]));
  }
  function hintMarkup(language) {
    const model = window.getMythicalDiceHints(view, language);
    const english = language === "en";
    const notice = !socket.connected
      ? (english ? "Disconnected. Advice uses the last received state. Reconnect before acting." : "连接已断开，建议基于最后收到的状态，请重连后再行动。")
      : pending
        ? (english ? "Your action is being confirmed. Advice refreshes when the new state arrives." : "行动正在确认，收到新状态后会自动更新建议。")
        : "";
    const items = model.items.map(item =>
      '<li class="mythical-dice-hint-item" data-hint-type="' + escapeHint(item.action?.type || "observe") + '">'
      + '<span class="mythical-dice-hint-priority">' + escapeHint(item.priority) + "</span>"
      + '<div class="mythical-dice-hint-content"><h3>' + escapeHint(item.title) + "</h3>"
      + item.reasons.map(reason => "<p>" + escapeHint(reason) + "</p>").join("")
      + "</div></li>").join("");
    return (model.step ? '<p class="mythical-dice-hint-step">' + escapeHint(model.step) + "</p>" : "")
      + '<p class="mythical-dice-hint-summary">' + escapeHint(model.summary) + "</p>"
      + (notice ? '<p class="mythical-dice-hint-notice">' + escapeHint(notice) + "</p>" : "")
      + '<ol class="mythical-dice-hint-list">' + items + "</ol>"
      + model.notes.map(note => '<p class="mythical-dice-hint-note">' + escapeHint(note) + "</p>").join("");
  }
  mythicalDiceHintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
    gameId: "mythical_dice",
    button: byId("HintBtn"),
    title: {zh: "💡 提示", en: "💡 Hint"},
    className: "mythical-dice-hint-dialog",
    onOpen: () => { mythicalDiceExplainWidget?.exit(); mythicalDiceHelpWidget?.close(); hideTip(); },
    render: (language) => hintMarkup(language),
  }) : {open() {}, close() {}, refresh() {}, isOpen: () => false};
  byId("HintBtn").addEventListener("click", () => mythicalDiceHintWidget.open());

  function renderStatus() {
    const me = own();
    const phase = view.phase;
    const labels = {
      bidding: "BIDDING", trick_review: "TRICK COMPLETE", round_review: "ROUND COMPLETE",
      final_review: "FINAL RESULTS", game_over: "GAME OVER",
    };
    text("Phase", phase === "playing" ? `ROUND ${view.round_number} · TRICK ${view.trick_number}` : labels[phase] || "WAITING");
    let status;
    if (phase === "game_over") status = "Game over";
    else if (phase === "bidding") status = me ? (me.bid_locked ? "Bid locked · waiting for the table" : "Study your dice · lock in your bid") : "The table is bidding";
    else if (phase === "playing") status = view.current_turn === view.you ? "Your turn · pick a die to roll" : `${name(view.current_turn)} is choosing a die…`;
    else if (phase === "trick_review") status = `${name(view.trick_result?.winner_id)} won the trick`;
    else if (phase === "round_review") status = `Round ${view.round_number} scored`;
    else status = "Final results";
    text("Status", status);
    text("Round", `Round ${view.round_number} / ${view.total_rounds}`);
    text("Trick", phase === "bidding" ? `${view.dice_per_player} dice each` : `Trick ${view.trick_number} / ${view.dice_per_player}`);
  }
  function renderLead() {
    const node = byId("Lead");
    node.replaceChildren(el("span", "mythical-dice-lead-label", "Lead"));
    if (view.phase === "bidding") { node.append(el("span", "", "—")); return; }
    const lead = view.lead_kind;
    node.append(el("span", `mythical-dice-swatch k-${lead || "none"}`),
      el("span", "", lead ? kindName(lead) : (view.trick.length ? "any colour" : "—")));
  }
  function renderTrick() {
    const container = byId("TrickDice");
    container.replaceChildren();
    const order = view.trick_order.length ? view.trick_order : view.players.map(player => player.player_id);
    container.style.setProperty("--md-seats", order.length);
    container.style.setProperty("--md-mobile-seats", Math.min(order.length, 3));
    order.forEach(pid => {
      const slot = el("div", "mythical-dice-trick-slot");
      slot.classList.toggle("is-winner", view.trick_result?.winner_id === pid);
      slot.classList.toggle("is-current", view.phase === "playing" && view.current_turn === pid);
      slot.classList.toggle("is-you", view.you === pid);
      const play = view.trick.find(entry => entry.player_id === pid);
      if (play) slot.append(rolledNode(play));
      else {
        const waiting = el("div", "mythical-dice-die is-waiting");
        waiting.append(el("span", "mythical-dice-face-big", "🎲"),
          el("span", "mythical-dice-die-name", pid === view.current_turn ? (pid === view.you ? "Your turn" : "Rolling…") : "Waiting"));
        slot.append(tip(waiting, "trick"));
      }
      slot.append(playerLabel("span", "mythical-dice-trick-name", pid));
      const player = view.players.find(entry => entry.player_id === pid);
      if (player) slot.append(tip(el("span", "mythical-dice-trick-target", `🎯 ${player.won} / ${player.bid ?? "—"}`), "target",
        `Won / Bid（🎯）：已赢 ${player.won} 墩，叫墩 ${player.bid ?? "—"}。`));
      container.append(slot);
    });
    const resultNode = byId("TrickResult");
    const result = view.trick_result;
    resultNode.classList.toggle("hidden", !result);
    if (result) {
      const scored = view.round_summary?.players.find(row => row.player_id === result.winner_id);
      const state = scored ? (scored.exact ? "earned" : "lost") : "pending";
      tip(resultNode, "result", `${name(result.winner_id)} wins the trick${result.bonus ? ` · ✨ ${result.bonus} ${state}` : ""}`);
      resultNode.textContent = `${name(result.winner_id)} wins the trick${result.bonus ? ` · ✨ ${result.bonus} ${state}` : ""}`;
    }
  }
  function renderBidsReveal() {
    const node = byId("BidsReveal");
    const show = view.phase !== "bidding";
    node.classList.toggle("hidden", !show);
    node.replaceChildren();
    if (!show) return;
    node.append(el("strong", "", "Bids"));
    view.players.forEach(player => {
      node.append(el("span", `mythical-dice-bid-chip${player.player_id === view.you ? " is-you" : ""}`, `${player.name}: ${player.bid ?? "—"}`));
    });
  }
  function renderHand() {
    const container = byId("Hand");
    container.replaceChildren();
    view.hand.forEach(die => container.append(handDieNode(die)));
    byId("HandStage").classList.toggle("is-empty", !view.hand.length);
    byId("HandBox").classList.toggle("hidden", !view.hand.length && view.phase !== "bidding");
    text("HandTitle", own() ? "Your dice" : "Spectating");
    const me = own();
    text("Target", me ? `🎯 Won ${me.won} / Bid ${me.bid ?? "—"}` : "Spectating");
    let hint = "Your dice will appear here.";
    if (view.phase === "bidding") hint = "Read your dice, then choose your bid below.";
    else if (isMyTurn()) hint = "Tap a die, then Roll. Greyed dice cannot follow the led colour.";
    else if (view.phase === "playing") hint = `Waiting for ${name(view.current_turn)}…`;
    else hint = "";
    text("HandHint", hint);
    const overlay = byId("Selection");
    const die = view.hand.find(entry => entry.id === selectedDie);
    byId("Hand").inert = !!die;
    overlay.classList.toggle("hidden", !die);
    if (die) text("SelectedLabel", `${kindName(die.kind)} · ${facesText(die)}`);
    byId("Roll").disabled = !die || !can("roll");
  }
  function renderBids() {
    const bidding = view.phase === "bidding";
    byId("BidBox").classList.toggle("hidden", !bidding);
    const container = byId("Bids");
    container.replaceChildren();
    if (!bidding) return;
    const me = own();
    text("BidProgress", `${view.players.filter(player => player.bid_locked).length} / ${view.players.length} locked`);
    if (me?.bid != null) selectedBid = me.bid;
    for (let bid = 0; bid <= view.dice_per_player; bid++) {
      const button = el("button", "", String(bid));
      button.type = "button";
      button.dataset.bid = String(bid);
      button.dataset.mdExplain = "bid";
      button.setAttribute("aria-label", `Bid ${bid}`);
      button.setAttribute("aria-pressed", String(selectedBid === bid));
      button.disabled = !can("bid");
      container.append(button);
    }
    byId("ConfirmBid").disabled = !can("bid") || selectedBid == null;
    text("ConfirmBid", me?.bid_locked ? "Locked ✓" : "Confirm Bid");
    text("BidHint", !me ? "Waiting for the table to bid." : me.bid_locked ? `Your bid: ${me.bid}. Waiting for the table.` : selectedBid == null ? "Choose how many tricks you will win." : `Bid ${selectedBid} of ${view.dice_per_player} tricks · Confirm to lock.`);
  }
  function renderScores() {
    const section = byId("RoundSummary");
    const summary = view.round_summary;
    section.classList.toggle("hidden", !summary);
    if (!summary) return;
    const final = view.phase === "final_review" || view.game_over;
    text("SummaryTitle", final ? "Final standings" : `Round ${summary.round_number} scores`);
    const container = byId("ScoreRows");
    container.replaceChildren();
    const rows = [...summary.players].sort((first, second) => (final ? second.total_score - first.total_score : 0));
    rows.forEach(row => {
      const node = el("div", `mythical-dice-score-row${final ? " is-final" : row.exact ? " is-exact" : " is-miss"}`);
      const head = el("div", "mythical-dice-score-head");
      head.append(playerLabel("strong", "", row.player_id));
      head.append(el("span", "mythical-dice-score-total", `Total ${row.total_score}`));
      const parts = el("div", "mythical-dice-score-parts");
      parts.append(el("span", "", `Bid ${row.bid} · Won ${row.won} ${row.exact ? "✓" : "✗"}`));
      parts.append(el("span", row.base >= 0 ? "is-pos" : "is-neg", `Base ${row.base >= 0 ? "+" : ""}${row.base}`));
      parts.append(el("span", row.bonus ? "is-pos" : "", `Bonus ${row.bonus ? "+" + row.bonus : row.bonus_available ? "0 of " + row.bonus_available : "0"}`));
      parts.append(el("span", "", `Round ${row.round_score >= 0 ? "+" : ""}${row.round_score}`));
      node.append(head, parts);
      if (final) {
        const rounds = view.score_history.map(round => round.players.find(entry => entry.player_id === row.player_id)).filter(Boolean);
        const base = rounds.reduce((total, entry) => total + entry.base, 0);
        const bonus = rounds.reduce((total, entry) => total + entry.bonus, 0);
        node.append(el("div", "mythical-dice-score-parts", `All rounds: base ${base} · bonus ${bonus}`));
      }
      container.append(node);
    });
  }
  function renderPlayers() {
    const container = byId("Players");
    container.replaceChildren();
    text("CrewCount", `${view.players.length} players`);
    view.players.forEach(player => {
      const node = el("article", "mythical-dice-player");
      node.dataset.mdExplain = "players";
      node.classList.toggle("is-you", player.player_id === view.you);
      node.classList.toggle("is-current", player.player_id === view.current_turn);
      node.classList.toggle("is-winner", view.winner_ids.includes(player.player_id));
      const heading = el("div", "mythical-dice-player-heading");
      heading.append(playerLabel("strong", "", player.player_id));
      const labels = [];
      if (player.player_id === view.you) labels.push("You");
      if (player.player_id === view.current_turn) labels.push("Rolling");
      if (player.is_bot) labels.push("Bot");
      if (view.ready.includes(player.player_id)) labels.push("Ready ✓");
      if (view.winner_ids.includes(player.player_id)) labels.push("Winner");
      heading.append(el("small", "", labels.join(" · ")));
      const stats = el("div", "mythical-dice-player-stats");
      const bid = player.bid ?? (player.bid_locked ? "🔒" : "…");
      stats.append(tip(el("span", "", `🎯 ${player.won} / ${bid}`), "target", `Won / Bid（🎯）：已赢 ${player.won} 墩，叫墩 ${bid}。`));
      stats.append(tip(el("span", "", `🏆 ${player.total_score}`), "score"));
      if (player.bonus) stats.append(tip(el("span", "", `✨ +${player.bonus}`), "bonus"));
      stats.append(tip(el("span", "", `🎲 ${player.hand_count}`), "hand"));
      node.append(heading, stats);
      if (player.captured?.length) {
        const pile = el("div", "mythical-dice-pile");
        player.captured.forEach(trick => {
          const row = el("span", "mythical-dice-pile-trick");
          trick.forEach(entry => row.append(faceChip(entry.face, entry.kind)));
          pile.append(row);
        });
        node.append(pile);
      }
      container.append(node);
    });
  }
  function renderBag() {
    const container = byId("Bag");
    container.replaceChildren();
    const counts = view.bag_counts || {};
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    text("BagTotal", `${total} left`);
    (view.dice_catalog || []).forEach(spec => {
      const row = el("div", "mythical-dice-bag-row");
      row.append(el("span", `mythical-dice-swatch k-${spec.kind}`), el("span", "mythical-dice-bag-name", kindName(spec.kind)),
        el("span", "mythical-dice-bag-count", `${counts[spec.kind] ?? 0} / ${spec.count}`));
      container.append(tip(row, spec.kind));
    });
  }
  function renderHistory() {
    const history = byId("History");
    const scroll = history.scrollTop;
    history.replaceChildren();
    [...(view.trick_history || [])].reverse().forEach(trick => {
      const faces = trick.plays.map(play => `${name(play.player_id)} ${faceText(play.face)}`).join(" · ");
      history.append(el("li", "", `Trick ${trick.trick_number}: ${name(trick.winner_id)} won · ${faces}`));
    });
    history.scrollTop = scroll;
    const scores = byId("ScoreHistory");
    scores.replaceChildren();
    (view.score_history || []).forEach(round => {
      const node = el("div", "mythical-dice-history-round");
      node.append(el("strong", "", `Round ${round.round_number} · ${round.dice_per_player} dice`));
      const chips = el("div", "mythical-dice-history-chips");
      round.players.forEach(row => chips.append(el("span", "", `${name(row.player_id)} ${row.bid}→${row.won} (${row.round_score >= 0 ? "+" : ""}${row.round_score})`)));
      node.append(chips);
      scores.append(node);
    });
  }
  function renderReview() {
    const review = byId("Review");
    const phase = view.phase;
    const active = ["trick_review", "round_review", "final_review"].includes(phase);
    review.classList.toggle("hidden", !active);
    if (!active) return;
    const kind = phase === "trick_review" ? "next_trick" : phase === "round_review" ? "next_round" : "confirm_results";
    text("ReviewTitle", phase === "trick_review" ? "Trick complete" : phase === "round_review" ? "Round complete" : "Final results");
    text("Ready", `${view.ready.length} / ${view.players.length} ready`);
    const button = byId("Next");
    button.textContent = kind === "next_trick" ? "Next Trick" : kind === "next_round" ? "Next Round" : "Confirm Results";
    button.disabled = !can(kind);
  }
  function render() {
    if (!view) return;
    panel.dataset.mdPhase = view.phase;
    renderStatus();
    renderLead();
    renderTrick();
    renderBidsReveal();
    renderHand();
    renderBids();
    renderScores();
    renderPlayers();
    renderBag();
    renderHistory();
    renderReview();
    const acting = can("roll") || can("bid");
    panel.classList.toggle("mythical-dice-your-turn", acting);
    document.body.classList.toggle("mythical-dice-needs-action", acting);
    mythicalDiceHintWidget?.refresh?.();
  }

  function dispatch(kind, fields = {}) {
    if (!view || !can(kind)) return;
    pending = true;
    const context = Object.fromEntries(["game_token", "round_number", "trick_number"].map(key => [key, view[key]]));
    sendAction({...context, type: kind, ...fields});
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pending = false; render(); }, 4000);
    render();
  }
  function deselect() {
    if (selectedDie == null) return;
    const previous = selectedDie;
    selectedDie = null;
    render();
    const button = byId("Hand").querySelector(`[data-die-id="${previous}"]`);
    button?.focus({preventScroll: true});
  }

  byId("Bids").addEventListener("click", event => {
    const button = event.target.closest("[data-bid]");
    if (!button || !can("bid")) return;
    selectedBid = Number(button.dataset.bid);
    renderBids();
  });
  byId("ConfirmBid").addEventListener("click", () => { if (selectedBid != null) dispatch("bid", {bid: selectedBid}); });
  byId("Hand").addEventListener("click", event => {
    const button = event.target.closest("[data-die-id]");
    if (!button || !can("roll") || !view.legal_die_ids.includes(button.dataset.dieId)) return;
    selectedDie = selectedDie === button.dataset.dieId ? null : button.dataset.dieId;
    renderHand();
    if (selectedDie) byId("Roll").focus({preventScroll: true});
  });
  byId("Roll").addEventListener("click", () => { if (selectedDie) dispatch("roll", {die_id: selectedDie}); });
  byId("Cancel").addEventListener("click", deselect);
  byId("Selection").addEventListener("click", event => { if (event.target === byId("Selection")) deselect(); });
  byId("Next").addEventListener("click", () => dispatch(view?.phase === "final_review" ? "confirm_results" : view?.phase === "trick_review" ? "next_trick" : "next_round"));

  function hideTip() { clearTimeout(tipTimer); tooltip.classList.add("hidden"); }
  function showTip(target, autoHide = false) {
    if (!target?.dataset?.mdTip) return;
    clearTimeout(tipTimer);
    tooltip.textContent = target.dataset.mdTip;
    tooltip.classList.remove("hidden");
    const rect = target.getBoundingClientRect(), box = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - box.width - 12))}px`;
    tooltip.style.top = `${rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7)}px`;
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }
  document.addEventListener("keydown", event => {
    if (panel.classList.contains("hidden") || event.key !== "Escape" || mythicalDiceHintWidget.isOpen()) return;
    hideTip();
    deselect();
  }, true);
  document.addEventListener("click", event => {
    if (!panel.classList.contains("hidden") && !event.target.closest("button, input, select, dialog, summary, a")) deselect();
  });
  panel.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-md-tip]")); });
  panel.addEventListener("pointerout", event => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("focusin", event => showTip(event.target.closest("[data-md-tip]")));
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("click", event => {
    if (event.target.closest("button, input, select, summary")) { hideTip(); return; }
    const target = event.target.closest("[data-md-tip]");
    if (target) showTip(target, true); else hideTip();
  });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);
  document.addEventListener("obg:help-lang", () => { hideTip(); if (view) render(); });

  function clearState() {
    mythicalDiceHintWidget.close();
    view = null; selectedDie = null; selectedBid = null; pending = false; renderSignature = null;
    byId("HandStage").classList.remove("is-empty");
    byId("Hand").inert = false;
    delete panel.dataset.mdPhase;
    panel.classList.remove("mythical-dice-your-turn");
    document.body.classList.remove("mythical-dice-needs-action");
    clearTimeout(pendingTimer);
    hideTip();
    ["Hand", "Players", "TrickDice", "Bids", "ScoreRows", "History", "ScoreHistory", "Bag", "BidsReveal"].forEach(suffix => byId(suffix).replaceChildren());
    ["BidBox", "Review", "RoundSummary", "TrickResult", "Selection", "HandBox"].forEach(suffix => byId(suffix).classList.add("hidden"));
    ["ConfirmBid", "Next", "Roll"].forEach(suffix => { byId(suffix).disabled = true; });
    text("Phase", "WAITING"); text("Status", "Waiting to start");
    text("Round", "Round —"); text("Trick", "Trick —");
    text("HandHint", "Your dice will appear here.");
  }
  function syncConfig(state) {
    const visible = state?.game_type === "mythical_dice" && state.status === "lobby";
    configBox.classList.toggle("hidden", !visible);
    configBox.setAttribute("aria-hidden", String(!visible));
    if (state?.game_type !== "mythical_dice") return;
    const signature = JSON.stringify([state.room_id, state.game_config]);
    if (signature !== configSignature) {
      byId("Variant").value = state.game_config?.variant || "standard";
      configSignature = signature;
    }
    if (visible && view) clearState();
  }
  window.getMythicalDiceConfig = () => view && currentRoomState?.status !== "lobby" ? {...view.config} : {variant: byId("Variant").value};
  window.renderMythicalDiceGameState = data => {
    if (data?.view?.game_id !== "mythical_dice" || currentGameType !== "mythical_dice") return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const incoming = data.view;
    const signature = JSON.stringify([data.room_id, incoming.game_token, incoming.revision, incoming.you]);
    if (signature === renderSignature) return;
    if (!view || view.game_token !== incoming.game_token || view.round_number !== incoming.round_number) selectedBid = null;
    if (!view || view.game_token !== incoming.game_token || view.trick_number !== incoming.trick_number || view.round_number !== incoming.round_number || !incoming.hand.some(die => die.id === selectedDie)) selectedDie = null;
    pending = false;
    clearTimeout(pendingTimer);
    hideTip();
    renderSignature = signature;
    view = incoming;
    render();
  };
  window.clearMythicalDiceState = clearState;
  window.showMythicalDiceHeaderActions = visible => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) {
      clearState();
      configBox.classList.add("hidden");
      configBox.setAttribute("aria-hidden", "true");
    } else if (typeof currentRoomState !== "undefined") {
      syncConfig(currentRoomState);
    }
  };
  function sync() {
    socket.on("room:state", syncConfig);
    socket.on("system:error", () => { pending = false; clearTimeout(pendingTimer); render(); });
    socket.on("disconnect", () => { pending = false; clearTimeout(pendingTimer); hideTip(); render(); });
    socket.on("connect", render);
    if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "mythical_dice") window.renderMythicalDiceGameState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, {once: true});
  else sync();
})();
