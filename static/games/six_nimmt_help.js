(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "six_nimmt",
    "title": {
      "zh": "谁是牛头王",
      "en": "6 nimmt!"
    },
    "basic": {
      "win": {
        "zh": "累计获得的牛头(🐮)最少者获胜。",
        "en": "Finish with the fewest penalty bullheads(🐮)."
      },
      "turn": {
        "zh": "所有人秘密选一张牌，同时揭开后按数字从小到大接入四行。",
        "en": "Everyone chooses a card secretly, then revealed cards are placed in ascending order."
      },
      "key": {
        "zh": "预测别人会出的牌，避免成为某行第六张或被迫吃下高罚分的一行。",
        "en": "Predict other cards to avoid becoming a sixth card or taking an expensive row."
      }
    },
    "rules": {
      "en": "<h3>Cards and simultaneous turns</h3><p>There are 104 unique numbered cards. Each round deals ten to each player and starts four rows with one card each. Everyone selects one card privately. Reveal only after all choices are submitted, then process cards from lowest number to highest.</p><h3>Placing and taking rows</h3><p>A card goes after the row whose last card is the largest number below it. If the new card would be sixth, take the previous five cards and leave your card as the new row. If your card is below all four row ends, choose a row to take and replace it. Bullhead symbols on captured cards are penalty points.</p><h3>Scoring and controls</h3><p>After ten cards, review the captured penalties. Continue according to the room’s round or score-limit configuration. Lowest total wins. Select and confirm your card without exposing it early. The forced row choice is a real decision, not a tooltip. Every human confirms reviews, and Help or Explain does not submit a card.</p>"
    }
  });
})();
