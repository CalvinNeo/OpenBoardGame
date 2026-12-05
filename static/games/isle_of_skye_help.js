(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "isle_of_skye",
    "title": {
      "zh": "斯凯岛",
      "en": "Isle of Skye"
    },
    "basic": {
      "win": {
        "zh": "通过本局选定的计分板块和终局奖励获得最高分。",
        "en": "Earn the most points from the chosen scoring tiles and end-game bonuses."
      },
      "turn": {
        "zh": "为抽到的地块定价并弃一块，购买别人的地块，再拼进自己的领地。",
        "en": "Price drawn tiles, discard one, buy from another player, and build your landscape."
      },
      "key": {
        "zh": "在售价、购买预算与当前轮次计分目标之间取舍。",
        "en": "Balance prices and buying power against the scoring conditions active this round."
      }
    },
    "rules": {
      "zh": "<h3>收入与定价</h3><p>每轮先得到城堡、道路上酒桶和落后补助等收入。秘密为待售地块定价并指定一块弃掉。提交后公开，已定价的钱暂时占用，必须能支付自己的价格。</p><h3>购买与建造</h3><p>按顺序可买一块对手待售地块或放弃。未卖出的自家地块要按自己定价付钱。把获得地块拼进领地，相邻地形必须匹配，符合规则的道路不一定相接。无合法位置的地块按系统处理。</p><h3>计分与终局</h3><p>每轮只结算轮次轨标出的计分条件，不是每次都结算全部四种。最终再计算卷轴、剩余金币等奖励。完整区域可能放大卷轴效果，费用与分数以本局地块和计分卡为准。全员查看回顾后继续。</p>"
    }
  });
})();
