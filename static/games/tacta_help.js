(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "tacta",
    "title": {
      "zh": "塔克塔",
      "en": "TACTA"
    },
    "basic": {
      "win": {
        "zh": "终局自己指定颜色仍可见的圆点最多者获胜。",
        "en": "Finish with the most visible dots in your assigned color."
      },
      "turn": {
        "zh": "从牌堆顶或底选一张，翻面或旋转后覆盖一个相同轮廓连接形。",
        "en": "Choose the top or bottom card, transform it and cover a connector of the same outline."
      },
      "key": {
        "zh": "盖住对手圆点并保住自己的圆点，同时遵守只能覆盖一张目标牌。",
        "en": "Cover opposing dots while preserving yours without overlapping more than one target card."
      }
    },
    "rules": {
      "zh": "<h3>选择与放置</h3><p>只能选洗好牌堆的顶牌或底牌，可用镜像两面。盖住一个露出的三角、正方或矩形，轮廓必须相同，圆点只是计分记号，带点可盖空白，反之亦然。新牌正面积只能覆盖一张目标牌，与第二张牌沿边接触可以，面积重叠不行。</p><h3>孤立与计分</h3><p>只有顶底两张都无法连通放置时，外围才出现孤立位置，允许开新组。每个未被盖住的圆点按卡牌印色得一分，在 Sabotage 中也不按操作者归属。并列共享胜利。</p><h3>模式</h3><p>Standard 每人十八张。Quick Round 选一或两套，每套六张。Limited Space 按公开种子顺序进行三个六张小轮，全员 Next Round 才清桌。Sabotage 两套，秘密选一整套传左边，分数仍归印色。几何素材为原创机械兼容图形，不是商用卡牌扫描。</p>"
    }
  });
})();
