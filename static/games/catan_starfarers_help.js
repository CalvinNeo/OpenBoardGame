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
      "zh": "<h3>生产与七点</h3><p>每座殖民地或空间港相邻的两颗行星，点数匹配的各生产一份资源，空间港不翻倍。储备按当前胜利分补充。某类资源供应不足以完整支付时，该类无人获得。掷出 7 后，超过手牌限制者秘密归还一半，当前船长再随机偷一张。</p><h3>建造费用</h3><p>殖民船(🚀)：矿、燃料、碳、食物各一。贸易船(🛸)：矿一、燃料一、货物二。空间港(🛰️)：碳三、食物二。飞船只能从己方空间港旁的两个空位之一发射。推进器(🚀)：燃料二，上限六个；火炮(💥)：碳二，上限六门；货舱环(📦)：矿二，上限五个。</p><h3>飞行与探索</h3><p>母舰摇出的结果决定航速，黑球触发遭遇。抵达暗区时发现星区并揭示行星点数。海盗基地要求有效炮力，冰冻星要求实体货舱，清除后获永久一分勋章。两颗相邻行星都没有障碍才可建殖民地。不能停在被占据的节点或他人的发射位；若殖民船在殖民点过夜，下回合须建殖民地或离开。贸易船停在停靠点必须立即建站，实体货舱环须多于前哨现有总站数，自己的也算；每座前哨最多五站。</p><h3>胜利分与隐私</h3><p>殖民地一分、空间港两分、贸易站一分、永久勋章一分、每两块声望一分，文明友谊标记两分。友谊卡是永久公开能力。手牌、储备顺序、遭遇和未探索区保密。飞行按边提交，遭遇朗读者断线时等待其回来，所有人点击 Next Turn 后进入下一回合。</p>",
      "en": "<h3>Production and sevens</h3><p>Each Colony or Spaceport receives one resource from each of its two adjacent planets that matches the roll. Spaceports do not double production. Earth Reserve aid depends on victory points. If the supply cannot pay everyone for one resource, nobody receives it. On a seven, captains above their hand limit secretly discard half, then the active captain steals one random card.</p><h3>Building</h3><p>Colony Ship(🚀): one Ore, Fuel, Carbon and Food each. Trade Ship(🛸): one Ore, one Fuel and two Goods. Spaceport(🛰️): three Carbon and two Food. Launch ships from either free site next to your own Spaceport. Booster(🚀): two Fuel, maximum six; Cannon(💥): two Carbon, maximum six; Freight Pod(📦): two Ore, maximum five.</p><h3>Flight and exploration</h3><p>Shake the mothership for speed; a black ball triggers an encounter. Reaching a hidden sector reveals it and its planetary numbers. A pirate base needs effective Cannons; an ice planet needs physical Freight Pods. Each cleared obstacle grants a 1-point medal. A colony site needs two unblocked neighbors. Ships cannot stop on occupied intersections or another captain’s launch site. A colony ship that waits on a colony site must settle there or leave next turn. A trade ship stopping at a docking point must build immediately. It needs more physical Freight Pods than stations already there, including your own. Each outpost holds at most five stations.</p><h3>Scoring and privacy</h3><p>Colonies, Trade Stations, permanent medals and each pair of Fame pieces are worth one point each. Spaceports and Friendship Markers are worth two. Friendship Cards give public benefits. Hands, reserve order, encounters and unexplored sectors are private. Movement is resolved edge by edge, and everyone clicks Next Turn before play continues.</p>"
    }
  });
})();
