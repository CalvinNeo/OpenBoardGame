(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "century_spice_road",
    "title": {
      "zh": "香料之路",
      "en": "Century: Spice Road"
    },
    "basic": {
      "win": {
        "zh": "建立香料引擎并购买分数牌，最终总分最高者获胜。",
        "en": "Build a spice engine and claim point cards to finish with the highest total."
      },
      "turn": {
        "zh": "每回合购买商人、打出商人、购买分数牌或休息，四选一。",
        "en": "Acquire a merchant, play a merchant, claim a point card, or rest."
      },
      "key": {
        "zh": "把低阶香料高效转换成订单需要的组合，并把握金币奖励。",
        "en": "Convert spices efficiently into useful orders and time valuable coin rewards."
      }
    },
    "rules": {
      "zh": "<h3>香料与金币</h3><p>香料价值从低到高为姜黄／黄(🟨)、藏红花／红(🟥)、豆蔻／绿(🟩)、肉桂／棕(🟫)。金币(🟡)和银币(⚪)提供终局额外分。订单显示需要支付的香料和获得的分数。</p><h3>四种行动</h3><p>购买商人时，向其左边每张牌支付一枚香料，拿取该牌及牌上香料。打出商人可获得香料、按指定比例交易或进行升级。交易可在同次行动中重复合法次数。购买分数牌需支付所列香料。休息收回自己已经打出的全部商人。</p><h3>容量与终局</h3><p>行动结束检查仓库容量，超出部分按界面选择丢弃。达到本人数所需分数牌数量会触发最后一轮，完成相同回合数后结算分数牌、金币银币及规则允许的剩余香料分。所有购买、兑换和弃置均需符合当前合法选择。</p>"
    }
  });
})();
