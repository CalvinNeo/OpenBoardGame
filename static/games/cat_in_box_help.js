(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "cat_in_box",
    "title": {
      "zh": "盒中猫",
      "en": "Cat in the Box"
    },
    "basic": {
      "win": {
        "zh": "经过每人一轮后总分最高者获胜。",
        "en": "Finish with the highest score after one round per player."
      },
      "turn": {
        "zh": "先预测赢墩数，再选择手牌数字与一个合法颜色来出牌。",
        "en": "Predict your trick count and then play a number into a legal declared color."
      },
      "key": {
        "zh": "管理尚可声明的颜色与公共格位，避免无牌可出的悖论。",
        "en": "Manage available colors and board slots to avoid a paradox."
      }
    },
    "rules": {
      "zh": "<h3>准备与预测</h3><p>牌面每个数字五张，人数对应数字上限为两人 5、三人 6、四人 8、五人 9。通常每人十张，五人九张。三人以上先弃一张，再预测赢 1–3 墩。</p><h3>出牌与颜色</h3><p>首出声明的颜色为本墩领色，红色是王牌。每次出牌必须使用自己尚未放弃的颜色，且公共板上该数字与颜色的格子未被使用。不跟领色会永久放弃本轮该颜色。</p><h3>计分与悖论</h3><p>通常每赢一墩得 1 分，预测正确再加自己标记最大连通组的大小。如果轮到自己却无合法牌可出，触发悖论，立即结束本轮并扣除等于自己已赢墩数的分数。回顾后全员确认再发牌。</p>"
    }
  });
})();
