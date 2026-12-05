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
        "zh": "牌库耗尽时，分得黄金总数最多者获胜。",
        "en": "Collect the most gold when the deck runs out."
      },
      "turn": {
        "zh": "经典模式抽牌并结算，手牌模式则选择一张手牌打出。",
        "en": "Draw and resolve a card in Classic mode, or play a hand card in Hand mode."
      },
      "key": {
        "zh": "在产金潜力高的矿井投资，同时避免和太多人平分收益。",
        "en": "Invest in productive mines without dividing their gold among too many tokens."
      }
    },
    "rules": {
      "zh": "<h3>卡牌与矿井</h3><p>矿工牌放进对应矿井，随后可以投资一个标记。黄金牌可放进任意有空间的矿井，每矿最多六张黄金牌。</p><h3>投资</h3><p>每人初始三个所有权标记，只有刚向该矿放入矿工后才能投资，不能在无关回合随意加入。</p><h3>分配与平手</h3><p>每矿黄金总值除以该矿全部标记数并向下取整，每人按自己标记数领取相应份额，余数丢弃。黄金最多者胜，平手比较未使用标记数。</p>"
    }
  });
})();
