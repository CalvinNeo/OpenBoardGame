(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "istanbul",
    "title": {
      "zh": "伊斯坦堡",
      "en": "Istanbul"
    },
    "basic": {
      "win": {
        "zh": "两人先集齐六颗红宝石(💎)，三至五人集齐五颗后完成最后一圈再比较。",
        "en": "Trigger the final circuit with six rubies(💎) in two players or five in three to five players."
      },
      "turn": {
        "zh": "移动商人与助手一至两格，处理目的地助手，再执行地点行动。",
        "en": "Move the merchant and assistants one or two spaces, handle an assistant, and resolve the destination."
      },
      "key": {
        "zh": "循环补货、卖货和换宝石，同时规划助手回收路线。",
        "en": "Plan a cycle of collecting goods, selling and buying rubies without stranding your assistants."
      }
    },
    "rules": {
      "en": "<h3>A merchant’s turn</h3><p>Move orthogonally one or two locations. Leave one assistant from your stack at the destination, or collect your assistant already there. Without either option, the action cannot be performed. Other merchants may require payment. Then resolve the location and any permitted encounters or bonus cards.</p><h3>Goods and routes</h3><p>Warehouses refill the matching good up to your cart capacity. Markets exchange specified goods for Lira(💰). Ruby locations require money, goods or progression such as mosque tiles and cart extensions. Buy extensions and plan a return route through previously dropped assistants. The fountain gathers assistants back.</p><h3>People and bonuses</h3><p>The governor and smuggler offer their printed exchange after a meeting. Family members can be sent to locations under the police-station rules and returned when caught. Bonus cards, mosques and special locations change particular costs or actions, with exact choices shown on their controls. Do not confuse a bonus-card action with the location’s normal action.</p><h3>End and controls</h3><p>After someone reaches the ruby target, finish the current circuit so players have equal turns. Compare rubies, then Lira, total goods and bonus-card count. Select a destination, read its legal action and confirm there. Explain gives the meaning of a location and its current action. Escape closes Help or cancels a pending choice.</p>"
    }
  });
})();
