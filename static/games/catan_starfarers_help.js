(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "catan_starfarers",
    "title": {
      "zh": "星际卡坦",
      "en": "CATAN: Starfarers"
    },
    "basic": {
      "win": {
        "zh": "在自己的回合达到 15 胜利分即获胜。",
        "en": "Reach fifteen victory points during your own turn."
      },
      "turn": {
        "zh": "生产资源、交易建造，再摇母舰决定航速和遭遇，最后移动飞船。",
        "en": "Produce, trade and build, then shake the mothership for speed and encounters before moving ships."
      },
      "key": {
        "zh": "平衡殖民、贸易、装备和声望，规划能到达并落脚的目的地。",
        "en": "Balance colonies, trade, upgrades and fame while planning legal destinations."
      }
    },
    "rules": {
      "zh": "<h3>生产与七点</h3><p>投两骰决定行星生产，每个殖民地或太空港在对应数字产一份资源，太空港不翻倍。储备按当前胜利分补充。某类资源供应不足以完整支付时，该类无人获得。投 7 后，超过手牌限制者秘密归还一半，再由当前船长随机偷一张。</p><h3>建造费用</h3><p>殖民船(🚀)：矿、燃料、碳、食物各一。贸易船(🛸)：矿一、燃料一、货物二。太空港(🛰️)：碳三、食物二。推进器(🚀)：燃料二。炮(💥)：碳二。货舱(📦)：矿二。交易与建造阶段按当前船长和供应规则进行。</p><h3>飞行与探索</h3><p>母舰摇出的结果提供全体本回合共享航速，黑球触发遭遇。移动进入暗区发现区域，进入未探索系统揭示数字。海盗基地要求有效炮力，冰冻星要求实体货舱，清除后获永久一分奖章。殖民船在合法空星系定居，贸易船须有超过现有站数的实体货舱才能建站。可以经过占用节点，但必须停在合法目的地。</p><h3>胜利分与隐私</h3><p>殖民地一分、太空港两分、贸易站一分、永久奖章一分、每两块声望一分，文明友谊标记两分。友谊卡是永久公开能力。手牌、储备顺序、遭遇和未探索区保密。飞行按边提交，遭遇 Reader 断线时等待其回来，所有人 Next Turn 后进入下一回合。</p>"
    }
  });
})();
