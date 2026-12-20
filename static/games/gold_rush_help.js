(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "gold_rush",
    "title": {
      "zh": "淘金热",
      "en": "Gold Rush"
    },
    "basic": {
      "win": {
        "zh": "牌库耗尽后，分得黄金总数最多的人获胜。",
        "en": "Collect the most gold once the deck runs out."
      },
      "turn": {
        "zh": "手牌模式选一张手牌打出，经典模式抽牌并立刻结算。",
        "en": "Play one hand card in Hand mode, or draw and resolve a card in Classic mode."
      },
      "key": {
        "zh": "在金多的矿井投资，同时别让太多标记分走你的收益。",
        "en": "Invest in rich mines without letting too many tokens split the pot."
      }
    },
    "rules": {
      "zh": "<h3>卡牌与矿井</h3><p>牌库里有两种牌：矿工牌(⛏️)和黄金牌(💰)。矿工牌要放进同名的矿井。黄金牌可以放进任意一座还没放满的矿井，每座矿最多放 6 张黄金牌。</p><h3>每回合做什么</h3><p>手牌模式从手牌里选一张打出，经典模式直接从牌库(🎴)顶抽一张并结算。打出矿工牌后，你可以花一个所有权标记(●)投资那座矿，也可以跳过。打出黄金牌后，你要选一座矿把它放进去。</p><h3>结算与胜负</h3><p>牌库抽完并且所有人的手牌都打完后进入结算。每座矿的黄金总值除以该矿的标记总数并向下取整，每个标记拿一份，余数作废。总分最高者获胜，平手时比较没用掉的标记数。</p><h3>终局确认</h3><p>结算后会显示每座矿的分账明细。每位玩家都确认之后，才会出现 Play Again。</p><h3>怎么打得好</h3><p>高分黄金牌尽量放进你占优的矿。低分黄金牌可以放进对手占优而且快放满的矿，占掉他们想要的格子。标记只有三个，刚放矿工时才是唯一的投资机会。</p>",
      "en": "<h3>Cards and mines</h3><p>The deck holds two kinds of cards: Miner cards(⛏️) and Gold cards(💰). A Miner card goes into the mine with the same name. A Gold card can go into any mine that still has space, and each mine holds at most 6 gold cards.</p><h3>Your turn</h3><p>In Hand mode you play one card from your hand. In Classic mode you draw the top card of the deck(🎴) and resolve it right away. After you place a Miner card you may spend one ownership token(●) to invest in that mine, or skip. After you play a Gold card you choose which mine takes it.</p><h3>Scoring and winning</h3><p>The game ends when the deck is empty and every hand is played. For each mine, the total gold is divided by the number of tokens there and rounded down. Every token earns one share, and the remainder is discarded. The highest total wins, and ties break by unused tokens.</p><h3>Confirming the result</h3><p>After scoring, the breakdown shows how each mine was shared. Play Again appears only after every player has confirmed the results.</p><h3>Playing well</h3><p>Put big Gold cards into mines you lead. Small Gold cards are useful in a mine a rival leads that is nearly full, because they take slots that rival wanted. You only have three tokens, and placing a Miner card is the only chance to invest.</p>"
    }
  });
})();
