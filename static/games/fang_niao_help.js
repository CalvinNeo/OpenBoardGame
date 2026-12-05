(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "fang_niao",
    "title": {
      "zh": "方鸟",
      "en": "Square Bird"
    },
    "basic": {
      "win": {
        "zh": "收集七种不同鸟，或让两种鸟各有至少三张，即可获胜。",
        "en": "Win with seven different birds or at least three birds in each of two types."
      },
      "turn": {
        "zh": "把手里同种鸟全部放到一行一端，再夹取中间的鸟并可组成鸟群收藏。",
        "en": "Play every bird of one type to a row end, capture between matching birds, and optionally bank a flock."
      },
      "key": {
        "zh": "利用行两端的同类鸟夹取需要的数量，兼顾多样和大鸟群。",
        "en": "Use matching endpoints to collect the right birds for variety or large flocks."
      }
    },
    "rules": {
      "zh": "<h3>开局</h3><p>四行各放三种不同的鸟。每人手牌八张，并已有一张鸟在个人收藏。</p><h3>放鸟与夹取</h3><p>选择一种鸟，把手中该种全部放在一行左端或右端。从该端向内找到第一张同种鸟，拿走中间所有鸟。若没有同种端点，或两端之间没有鸟，改为抽两张。</p><h3>收藏与换手</h3><p>回合可把达到条件的一种鸟组成鸟群，按小鸟群保留一张或大鸟群保留两张进入收藏，其他弃掉。若手牌清空，所有人弃手并重抽八张。先达到七种，或两种各至少三张，立即获胜。</p>"
    }
  });
})();
