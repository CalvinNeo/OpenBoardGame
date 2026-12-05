(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "point_salad",
    "title": {
      "zh": "得分沙拉",
      "en": "Point Salad"
    },
    "basic": {
      "win": {
        "zh": "用分数牌为自己的整份蔬菜收藏计分，总分最高者获胜。",
        "en": "Use point cards to score your entire vegetable collection and finish with the highest total."
      },
      "turn": {
        "zh": "每回合拿一张分数牌或两张市场蔬菜，也可把已有分数牌翻成蔬菜。",
        "en": "Take one point card or two market vegetables, optionally flipping owned point cards first."
      },
      "key": {
        "zh": "围绕多张计分条件收菜，同时留意负分和多数竞争。",
        "en": "Build overlapping scoring conditions while avoiding penalties and losing majorities."
      }
    },
    "rules": {
      "zh": "<h3>两种拿牌</h3><p>选择 A、B、C 牌堆顶部的一张分数牌，或选择市场任意两张蔬菜。只剩一张蔬菜时拿该张。先选牌，再点对应 Take，重复点选可取消。空白或 Escape 清除未提交选择。</p><h3>翻面与计分</h3><p>自己回合可选择已有分数牌翻成背面的蔬菜，并与下一次 Take 一起执行。这样永久失去该计分规则并得到蔬菜，不能翻回。每张分数牌都独立计算整份收藏，同一蔬菜可为多张牌计分。条件可能按单种数量、完整组合、不同种类、奇偶、最多或最少计分。具体正负分和并列规则以牌面为准。</p><h3>图例</h3><p>生菜(🥬)、甜椒(🫑)、番茄(🍅)、胡萝卜(🥕)、洋葱(🧅)、卷心菜(🟣)。紫圆点代表卷心菜，pts 代表分数。市场与牌堆耗尽后结算全部计分牌，查看个人分数组成。</p>"
    }
  });
})();
