(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "terra_nova",
    "title": {
      "zh": "神秘小地",
      "en": "Terra Nova"
    },
    "basic": {
      "win": {
        "zh": "五轮后把过程分、资源分与最大连通区域分相加，最高者获胜。",
        "en": "After five rounds, win with the highest action, resource and largest-network score."
      },
      "turn": {
        "zh": "选择改造建造、升级、航运、桥梁、魔力行动、特殊行动或退出。",
        "en": "Terraform and build, upgrade, improve shipping, bridge, take power or special actions, or pass."
      },
      "key": {
        "zh": "结合种族收入和当轮计分，扩大能连成城镇的领地。",
        "en": "Coordinate faction income with round scoring and grow a network that can form towns."
      }
    },
    "rules": {
      "en": "<h3>Setup and rounds</h3><p>Choose different-color factions. Start at zero points and shipping, with eight power(🟣) split 2/2/4 across bowls I/II/III. Reveal five scoring tiles and player-count-plus-three bonus tiles. Place initial houses in forward and reverse order, with the printed faction exception, then choose bonus tiles in reverse. Each round gains income before players alternate main actions until everyone passes. First to pass starts next round. Even in round five, passing changes the bonus tile and collects its accumulated money.</p><h3>Terrain and construction</h3><p>The terrain ring is lake, forest, wasteland, desert and swamp. Rivers cannot hold buildings. Build on your home terrain, paying the shortest terraforming distance, normally zero to two shovels(⛏️), at six coins(💰) each. A house costs four, a trading post seven next to an opponent or ten otherwise, and a palace fourteen. Shipping upgrades cost eight and score two, three then four. A bridge costs ten and uses a preset legal site. Faction abilities can change costs. Reach targets through adjacency, bridges or shipping, not a house newly built in the same action.</p><h3>Power, income and towns</h3><p>Power income moves tokens from I to II, then II to III. Spending moves III to I. Neighbor construction grants power without costing points. Bowl III power can exchange one-for-one for coins without a main action. Public actions have printed power costs and are once per round. Building income adds the uncovered slots on your faction tracks. Upgrading returns the old building and covers its income again. Towns normally need four buildings with total strength seven, connected by adjacency or bridges, with faction exceptions. Buildings already used in a town cannot form another.</p><h3>Bonuses and end</h3><p>Bonus tiles give income, special actions, shipping or pass scoring. Exact faction palace abilities, income tracks and bonus rewards stay in the live reference. Round tiles score their printed actions immediately. After five rounds, convert remaining bowl III power to coins, then three coins to one point. Largest connected networks score twelve, eight, four and zero, averaging tied places and rounding down. Permanent shipping counts for the final network, temporary shipping does not. Highest total wins and ties share.</p><h3>Controls</h3><p>Select map spaces, buildings or legal actions and confirm the shown costs. Cancel, empty space or Escape drops a selection. Main-action completion and Next Round do not require a second confirmation. Map drag, pinch and reset affect only the view. Every round and the final result wait for human confirmations.</p>"
    }
  });
})();
