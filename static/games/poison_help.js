(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "poison",
    "title": {
      "zh": "毒药",
      "en": "Poison"
    },
    "basic": {
      "win": {
        "zh": "每人一轮后，累计罚分最少者获胜。",
        "en": "Have the fewest penalty points after one round per player."
      },
      "turn": {
        "zh": "打一张药水到合法坩埚，若总值超过 13 就收走原来的所有牌。",
        "en": "Play one potion to a legal cauldron, taking its old cards if the total exceeds thirteen."
      },
      "key": {
        "zh": "控制爆锅时机，并争取单一颜色独占多数以免除该色罚分。",
        "en": "Manage overflow and seek an untied color majority to avoid that color’s penalties."
      }
    },
    "rules": {
      "zh": "<h3>牌组与锅色</h3><p>红、蓝、紫药水各十四张：三个 1、三个 2、两个 4、三个 5、三个 7。另有八张值为 4 的毒药(☠️)，共五十张。同色药水必须共用一口锅，毒药可进任何锅。空锅或只有毒药的锅尚无颜色，第一张彩色牌决定当前锅色。</p><h3>十三与收牌</h3><p>总值恰好 13 安全。新牌使总值超过 13 时，收走原锅所有牌并暗放，触发牌留作新锅第一张。回合中只公开每人的收牌数量，不公开其身份。</p><h3>计分与轮次</h3><p>彩色药水每张罚 1，毒药每张罚 2。每色只有独占最多者免该色罚分，并列无免罚，毒药永不能免。锅中剩牌不计分。每轮先手在发牌者左边，空手自动跳过。三人时移出暗藏第四手，永不公开。全员 Next Round 后继续，最低累计罚分胜，平手共享。</p>"
    }
  });
})();
