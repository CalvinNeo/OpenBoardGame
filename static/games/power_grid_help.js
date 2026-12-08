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
      "en": "<h3>Edition and setup</h3><p>Play on the classic Germany map with 2–6 players. Pick the required number of connected regions and give each player 50 Elektro (💰). Cash is private, but power plants (🏭), city networks (🏠) and fuel are public.</p><h3>Order and auctions (🔨)</h3><p>Player order follows connected cities, then highest plant number. The first round starts in random order and re-ranks players after auctions. Nominate plants in player order, starting a bid at or above the plant's number. Bid clockwise until only the buyer remains.</p><ul><li>Each player buys at most one plant per round and must buy one in the first round.</li><li>Passing during bidding skips that plant. Passing instead of nominating skips all remaining auctions that round.</li><li>If someone wins a plant you nominated, you can nominate another.</li><li>If the new plant takes you over the limit, discard an old one and keep only the fuel you can store in compatible plants. The limit is four plants in a two-player game and three otherwise.</li></ul><h3>Fuel</h3><p>Buy fuel in reverse player order, starting with the cheapest available unit. Plants can store twice their operating fuel requirement. Hybrids can hold coal and oil in any mix, but both share that limit. A renewable plant (🌿) uses no fuel. You can move fuel between your compatible plants.</p><h3>Building the network (🏠)</h3><p>Build in reverse player order. Your first city costs only its slot. Later cities also cost the cheapest legal route from your network. Routes can pass through unoccupied or full cities, but not through inactive regions. You cannot buy two slots in the same city.</p><ul><li>The first slot costs 10 Elektro (💰) and is open in Step 1.</li><li>The second slot costs 15 Elektro (💰) and opens in Step 2.</li><li>The third slot costs 20 Elektro (💰) and opens in Step 3.</li></ul><h3>Power and income (⚡)</h3><p>Each plant can run once per round if you can pay its full fuel cost. You may run fewer plants to save fuel. Income depends on the lower of your output and the number of cities you have connected. Refill the fuel market from the supply, then wait for everyone to confirm the round review.</p><h3>Steps and the plant market</h3><p>In Steps 1 and 2, four plants are available and four are in the future market. Step 2 opens after building ends in a round where a company reaches the threshold for the player count. Revealing the Step 3 card leaves six plants available once the current phase is finished. Plants numbered at or below the largest network size are removed and replaced.</p><h3>Game end (🏁)</h3><p>When a company reaches the end threshold, finish the building phase before scoring. Compare the most cities each player could power with their current plants and fuel, then remaining cash and connected cities. Players still tied share the victory. No income is paid in the final round.</p>"
    }
  });
})();
