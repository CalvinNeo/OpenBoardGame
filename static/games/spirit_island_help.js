(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "spirit_island",
    "title": {
      "zh": "灵迹岛",
      "en": "Spirit Island"
    },
    "basic": {
      "win": {
        "zh": "根据当前恐惧等级清除指定入侵者，或获得最后一张恐惧牌，全队共同获胜。",
        "en": "Win together by clearing the invaders required at the current terror level or earning the final fear card."
      },
      "turn": {
        "zh": "成长并支付能量打出法术，依序处理快速、入侵者和慢速阶段。",
        "en": "Grow, pay for power cards, and resolve fast powers, invaders and slow powers in sequence."
      },
      "key": {
        "zh": "协调各精灵的范围与元素，在蹂躏前保护土地并制造恐惧(👁️)。",
        "en": "Coordinate range and elements to protect lands before ravage and generate fear(👁️)."
      }
    },
    "rules": {
      "en": "<h3>Victory and defeat</h3><p>At terror I remove every invader, at II every town and city, and at III every city. Earning the final fear card wins immediately. Lose if a spirit has no presence(●), the blight(☠️) supply empties, or exploration requires an invader card that cannot be drawn. Fear fills a pool to earn fear cards, resolved during the fear phase.</p><h3>Round sequence</h3><p>Choose growth(🌱), place presence, gain track income and prepare paid power cards(🃏), then Ready. Resolve fast powers(⚡), followed by fear, ravage, build and explore. Advance invader cards, resolve slow powers(🐢), then let time pass(🌙), discarding played powers and clearing temporary effects. Players may coordinate power order within fast and slow phases. Each power normally resolves once unless an explicit repeat says otherwise.</p><h3>Lands and units</h3><p>Lands have mountain(⛰️), jungle(🌳), sand(🏜️) or wetland(💧) terrain. A sacred site(◎) is two or more of one spirit’s presence. Explorers(🚶), towns(🏘️) and cities(🏙️) have one, two and three health and damage. Destroying a town generates one fear and a city two. Removing or pushing does not. Dahan(🛖) have two health and surviving Dahan retaliate for two. Invaders damage land and Dahan simultaneously, so Dahan do not absorb land damage. Defense(🛡️) reduces total invader damage. At least two land damage adds blight and destroys one presence from each spirit there. Existing blight cascades to a neighbor.</p><h3>Range and elements</h3><p>Measure range from the specified presence or sacred site through adjacent lands. Range zero is the source land. Gather moves units from neighbors into the target, while push moves them out. Played cards provide their elements for the round without consuming them when used. Innate thresholds require sun, moon, fire, air, water, earth, plant or animal elements as printed. The server validates targets and handles multi-step damage, gather, push and cascades.</p><h3>Learning edition and controls</h3><p>Four low-complexity base spirits use preset power progression for the first seven gains, then draw four and keep one. Major powers require forgetting a power. This edition has 74 base powers and base fear cards, without adversaries, scenarios, events, expansions or blight cards. Maps use A, A/C, B/C/D or A/B/C/D by player count. Drag and pinch or wheel to navigate, Fit shows the island, and Adjacent lists clarify land neighbors. Choose a power and legal option before Confirm. All players confirm the round review.</p>"
    }
  });
})();
