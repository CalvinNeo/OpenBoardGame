(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "power_grid",
    "title": {
      "zh": "电力公司",
      "en": "Power Grid"
    },
    "basic": {
      "win": {
        "zh": "终局能供电的城市(🏠)最多者获胜，平手再比较资金和城市数。",
        "en": "Win by powering the most cities(🏠) at the end, with money and connected cities breaking ties."
      },
      "turn": {
        "zh": "每轮依顺序参加电厂竞拍、买燃料、连接城市并为城市供电。",
        "en": "Each round, bid for plants, buy fuel, connect cities, and supply electricity."
      },
      "key": {
        "zh": "协调电厂容量、燃料成本和扩张速度，而不是只追求连接城市数。",
        "en": "Balance generating capacity, fuel costs and network growth instead of only connecting cities."
      }
    },
    "rules": {
      "en": "<h3>Edition and setup</h3><p>This table uses the classic Germany map for 2–6 players. Choose the connected map regions required for the player count before play. Power plants(🏭) burn fuel or use renewable energy to supply cities(🏠). Elektro(💰) is money, not victory points. The board and room configuration show the current map and step.</p><h3>Order and auctions</h3><p>Player order is ranked by connected cities, then highest plant number. In order, nominate an available plant or pass. Bid at least its number and increase bids until one player remains. Each player buys at most one plant per round. The usual plant limit is three, with the two-player exception shown by the game. Replacing a plant requires discarding one and retaining only legally storable fuel.</p><h3>Fuel and construction</h3><p>Buy resources in reverse player order, paying each occupied market space. Coal, oil, garbage and uranium power their matching plants. Hybrid plants accept coal or oil. A plant normally stores twice its operating fuel requirement. Build in reverse player order, paying the city space plus the cheapest legal connection from your existing network. The first city has no connection fee. A city cannot contain two of your houses. Step 1 allows one player per city, Step 2 two and Step 3 three, with higher occupancy costs.</p><h3>Power and income</h3><p>Choose which plants to operate, consume their fuel, and power no more cities than you have connected. Capacity may be partly wasted. Income follows the powered-city income table rather than plant numbers. You can choose to power fewer cities to save fuel. Resource refills and plant-market changes use the current player count and step.</p><h3>Steps and ending</h3><p>Step 2 begins when a player reaches the city threshold for the player count. The Step 3 card changes the plant market and city occupancy rules. Reaching the game-end construction threshold makes the coming supply phase final. Compare cities actually powered, then remaining money, then connected cities. Follow the displayed costs, thresholds, replacement choices and final score breakdown.</p><h3>Controls</h3><p>Choose an auction, market resource, city or plant on its own area and confirm the shown legal choice. Cancel or Escape drops an unsubmitted selection. Every round review waits for player confirmation. Explain describes a highlighted control without buying, bidding or building. Hover or tap informational symbols for their meaning.</p>"
    }
  });
})();
